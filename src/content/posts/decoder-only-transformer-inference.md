---
author: Pulkit
pubDatetime: 2026-11-11T00:21:00+05:30
title: "Decoder-Only Transformers: What Actually Happens During Inference?"
slug: decoder-only-transformer-inference
featured: true
draft: false
tags:
  - transformers
  - llm
  - inference
  - kv-cache
description: "Follow prefill, decode, tensor shapes, KV caching, and memory bandwidth through decoder-only transformer inference."
---

A language model can read a thousand-token prompt in one forward pass, yet it usually writes its answer one token at a time. The weights are the same in both cases. Why does the workload change so much?

The answer starts with a dependency: the next token is not known until we choose it. From that dependency follow two distinct phases, a growing memory called the KV cache, and a serving problem that is as much about moving data as doing arithmetic.

This post follows a request through a dense, causal decoder-only transformer. We will use a modern pre-normalized block with rotary position embeddings and grouped-query attention as our running example. These are architectural choices, not requirements of every decoder-only model. Mixture-of-experts routing, sliding-window attention, and multimodal inputs are outside our main example.

## 1. Start with the slowest implementation

Suppose our prompt is `The sky is`. For illustration, treat each word as one token; a real tokenizer may split text differently.

We run the prompt through the model and choose `blue`. To choose the following token, the simplest implementation runs `The sky is blue` through the model again. Then it runs the next, longer sequence again.

This is correct, but wasteful. Each pass recomputes representations for tokens that were already processed.

The opportunity comes from **causal attention**: a token may use itself and earlier tokens, but never later ones. Appending `blue` therefore cannot change the earlier representations of `The`, `sky`, or `is`, assuming unchanged weights, positions, masks, and inference settings.

We can preserve the information that future tokens need from those earlier positions. That is the motivation for the KV cache. Before we build it, we need to see what one forward pass produces.

## 2. What “decoder-only” means

A decoder-only language model maps a sequence of token IDs to next-token scores. It has no separate encoder supplying source representations through cross-attention in the architecture described here.

The input first becomes a sequence of vectors. Those vectors pass through repeated transformer blocks, then a final normalization and a projection into vocabulary scores, called **logits**. A selection rule turns those scores into the next token.

![Decoder-only architecture with residual paths and a separate KV cache for every layer.](/assets/decoder-inference/architecture.png)![Decoder-only architecture with residual paths and a separate KV cache for every layer.](/assets/decoder-inference/architecture-dark.png)

_Each block has its own weights and its own cached keys and values. The diagram shows one representative pre-normalized block._

Use these illustrative dimensions throughout:

| Quantity                             | Symbol |   Value |
| ------------------------------------ | ------ | ------: |
| Concurrent sequences in this example | B      |       1 |
| Prompt tokens                        | S      |   2,048 |
| Hidden width                         | D      |   4,096 |
| Transformer layers                   | L      |      32 |
| Query heads                          | Hq     |      32 |
| Key/value heads                      | Hkv    |       8 |
| Width per head                       | d      |     128 |
| Vocabulary entries                   | Vocab  | 128,000 |

These are explanatory dimensions, not a claim about a particular released checkpoint. Here, `Hq × d = D`.

Token IDs have shape `[1, 2048]`. An embedding lookup replaces each ID with a 4,096-number vector, producing `[1, 2048, 4096]`. The embedding table itself has shape `[128000, 4096]`.

The sequence dimension counts positions. The hidden dimension counts features at each position. Keeping those two ideas separate makes the rest much easier to follow.

## 3. Inside a block: mixing positions, then transforming features

The attention sublayer lets positions exchange information. The feed-forward sublayer transforms each position's features independently, with the same learned weights used at every position. Residual additions preserve a direct path for the incoming representation.

In our pre-normalized example, the block performs:

1. Normalize the input and run causal self-attention.
2. Add the attention result to the original input.
3. Normalize that updated representation and run the feed-forward network.
4. Add the feed-forward result back to its input.

The block starts and ends with shape `[B, S, D]`.

### Queries ask; keys match; values contribute

From the normalized hidden states, three learned projections produce queries, keys, and values. A query at the current position is compared with keys at allowed positions. Those comparisons determine how much each corresponding value contributes to the output.

That is a useful lookup analogy, but it has limits: a key is not a database identifier, and the model generally blends many values instead of retrieving exactly one record.

Our projection shapes are:

| Projection | Weight shape   | Output before splitting heads |
| ---------- | -------------- | ----------------------------- |
| Query      | `[4096, 4096]` | `[B, S, 4096]`                |
| Key        | `[4096, 1024]` | `[B, S, 1024]`                |
| Value      | `[4096, 1024]` | `[B, S, 1024]`                |

After splitting into heads and rearranging dimensions, queries have shape `[B, 32, S, 128]`; keys and values each have shape `[B, 8, S, 128]`. Four query heads share each key/value head. This is **grouped-query attention**, or GQA. It reduces stored K/V data relative to using 32 independent K/V heads. It is a model design or conversion-and-training choice, not a lossless switch to flip on an arbitrary checkpoint. [1]

Our example uses **rotary position embeddings**, or RoPE, to transform queries and keys according to their positions before attention. This makes their comparisons position-sensitive. Standard RoPE does not apply the same rotation to values. [2]

### From matching scores to an output

Imagine a query has three allowed positions. After scaling, their matching scores are `[2, 1, 0]`. Softmax converts them into approximately `[0.665, 0.245, 0.090]`. If their values were the simple two-number vectors `[10, 0]`, `[0, 10]`, and `[0, 0]`, the resulting output would be approximately `[6.65, 2.45]`.

Real heads use 128-number values, but the operation is the same: compute weights, then form a weighted sum.

For a single head, that process is summarized as:

```text
scores  = Q @ transpose(K) / sqrt(d)
weights = softmax(scores + causal_mask)
output  = weights @ V
```

`Q @ transpose(K)` compares each query with each key. Dividing by `sqrt(d)` controls the scale of dot products as head width grows. The mask gives forbidden future positions a score of negative infinity before softmax, so their weights become zero. Here `V` means the value tensor, not vocabulary size.

During prefill, a head conceptually has an `[S, S]` score matrix. During one-token decode, it has a `[1, T]` score row, where `T` is the number of positions available after adding the current token. Efficient kernels need not materialize these full intermediate matrices.

Head outputs are combined and projected back to hidden width. Then the feed-forward network processes the result. For example, a gated network can project `[B, S, D]` into two `[B, S, F]` tensors, apply a nonlinearity to one, multiply them elementwise, and project back to `[B, S, D]`. The intermediate width `F` is model-specific.

Attention is not the entire inference cost. Those feature projections and feed-forward matrices also require substantial arithmetic and weight traffic.

## 4. Prefill and decode are different shapes of the same model

All prompt tokens are already known, so we can process their positions in parallel within each layer while applying the causal mask. Layers still depend on preceding layers. Processing the prompt is called **prefill**.

For our 2,048-token prompt, prefill produces the per-layer K/V cache and a final hidden state at each position. The hidden state at the **last prompt position** supplies the scores for the first generated token. A serving implementation can project only the needed final position into vocabulary logits rather than computing vocabulary scores for every prompt position.

After selecting that first token, we feed it back through the model to predict the second. This is **decode**.

![Prefill produces the first output token; subsequent decode passes consume the previously selected token and extend the cache.](/assets/decoder-inference/token-lifecycle.png)![Prefill produces the first output token; subsequent decode passes consume the previously selected token and extend the cache.](/assets/decoder-inference/token-lifecycle-dark.png)

_A selected token enters the cache when it is subsequently processed. Selecting a token does not itself create its keys and values._

| Work                                 | Prefill                | One decode iteration     |
| ------------------------------------ | ---------------------- | ------------------------ |
| New positions processed per sequence | All S prompt positions | One                      |
| Hidden-state input shape             | `[B, S, D]`            | `[B, 1, D]`              |
| Queries per head                     | S                      | 1                        |
| Cache update                         | Store prompt K/V       | Append current token K/V |
| Next-token prediction used           | Last prompt position   | Current position         |

Why not generate the entire answer in one parallel pass too? Because we do not yet know the inputs at those positions. Token two depends on the choice of token one. Prompt positions are known; generated positions must be chosen.

This does not mean a GPU processes only one token globally. It can decode one new position for each of many independent sequences in a batch.

## 5. The KV cache saves computation by keeping state

At every layer, future attention needs previous keys and values. It does not need previous queries, which were used to compute the outputs at those earlier positions.

During decode, each layer computes the new token's query, key, and value, appends the new K/V, and attends over the available cache. The resulting hidden state moves to the next layer, which has a different cache. This is the reuse described in the Hugging Face caching documentation. [3]

The cache is not a copy of the model weights, a cache of final answers, or a single shared tensor for all layers. It is request-dependent attention state.

It also does not make attention independent of context length. We avoid recomputing old representations, but a new query still reads earlier keys and values in full-context attention.

### Deriving the memory bill

For one token at one layer, our example stores eight key vectors and eight value vectors. Each vector contains 128 numbers. At two bytes per number, that is:

```text
2 × 8 × 128 × 2 = 4,096 bytes per token per layer
```

Across 32 layers, one cached token costs 131,072 bytes, or 128 KiB. At 8,192 cached tokens, one sequence uses exactly 1 GiB for K/V under these assumptions.

The general bookkeeping is:

```text
KV bytes = 2 × L × B × T × Hkv × d × bytes_per_element
```

The leading two counts keys and values. `L` counts layers, `B × T` counts cached positions across equal-length sequences, and `Hkv × d` counts numbers per key or value. For unequal lengths, replace `B × T` with the sum of cached sequence lengths.

| Cached tokens per sequence | One sequence | 32 equal-length sequences |
| -------------------------: | -----------: | ------------------------: |
|                      2,048 |      256 MiB |                     8 GiB |
|                      8,192 |        1 GiB |                    32 GiB |
|                     32,768 |        4 GiB |                   128 GiB |

These are derived payload sizes, not measured allocations. They exclude block padding, metadata, temporary activations, and workspaces, and assume no prefix sharing or cache quantization. Multi-GPU partitioning changes the per-device allocation; some configurations also replicate K/V data.

With 32 K/V heads instead of eight, this example's payload would be four times larger. That is why the attention architecture matters to serving capacity.

## 6. Why decode often waits for memory

Imagine a dense model whose matrix weights occupy roughly 16 GB in BF16. At batch size one, each decode step applies those matrices to one new position. The GPU performs relatively little arithmetic for each weight it reads.

Prefill applies the same matrices to many prompt positions. That gives larger matrix multiplications and much more opportunity to reuse weights. Consequently, prefill is often compute-heavy, while small-batch decode is often limited by memory bandwidth. These are workload tendencies, not universal laws.

![Weights shared across requests and per-request KV state move from GPU HBM to on-chip computation.](/assets/decoder-inference/memory-flow.png)![Weights shared across requests and per-request KV state move from GPU HBM to on-chip computation.](/assets/decoder-inference/memory-flow-dark.png)

_“Reading weights” usually means movement within the GPU memory hierarchy, not downloading the model or transferring it from CPU RAM every token._

For scale, NVIDIA lists 3.35 TB/s of HBM bandwidth for the H100 SXM. [4] If each decode iteration streams 16 GB of weights once from HBM, the weight-transfer-only lower bound is:

```text
16 × 10^9 bytes / (3.35 × 10^12 bytes/second)
    ≈ 0.00478 seconds
    ≈ 4.8 ms
```

This is an idealized bound, **not a predicted or measured token latency**. It assumes peak bandwidth, ignores K/V reads, activations, communication, kernel overhead, and computation, and approximates all those weights as streamed once. Real execution can take materially longer.

Batching helps because a matrix's weights can serve many sequences in the same operation. But each unrelated sequence brings its own cache. Increasing batch size amortizes weight traffic while growing K/V traffic and memory use. Eventually the bottleneck shifts.

A useful first approximation for a kernel is:

```text
time ≥ max(FLOPs / compute_rate, bytes_moved / bandwidth)
```

Both resource requirements must be satisfied. The expression assumes ideal overlap and utilization; an entire model adds sequential dependencies and overhead. Use it to identify a plausible bottleneck, not as a substitute for profiling.

## 7. Optimizations make sense once you name the waste

### FlashAttention: avoid large attention intermediates

A naive prefill implementation writes a large attention score matrix to HBM, reads it for softmax, and moves more data to form the weighted values. FlashAttention tiles the calculation and maintains softmax statistics so it need not store the full quadratic intermediate in HBM. It computes exact attention up to floating-point effects. It does not turn full attention into a linear-arithmetic algorithm. [5]

### PagedAttention: avoid reserving and fragmenting cache memory

Requests grow to different lengths and finish at different times. Reserving one large contiguous cache region per request wastes space. PagedAttention maps logical token blocks to physical cache blocks, enabling more flexible allocation and sharing. It reduces allocation waste; it does not reduce the raw K/V payload per token for a fixed architecture and precision. [6]

These techniques address different problems and can coexist: one improves attention computation's data movement, while the other improves cache organization.

### Scheduling: keep useful work flowing

With a fixed batch, short requests can finish while long requests continue, leaving wasted capacity. A scheduler that admits and removes requests between iterations can use that capacity for new work. Scheduling also determines whether a long prefill delays the decode steps of active requests.

Splitting a long prefill into chunks offers more scheduling opportunities. It does not remove the prompt's mathematical work. The right chunk size balances throughput, time to first token, and the gaps between streamed tokens.

### Prefix caching: reuse only the same computation

If two requests begin with the same token prefix under compatible model, adapter, positional, and attention settings, their prefix state can be reused. Similar wording is insufficient. Identical words after different preceding contexts generally have different cached representations.

Reusing a prefix can avoid its repeated prefill, but later decode still attends to that prefix. Cache identity and access isolation also matter when requests belong to different users.

### Quantization and speculation: two different levers

Weight quantization reduces weight storage and potentially weight traffic. KV quantization targets the growing cache instead. Neither guarantees a proportional speedup: kernel support, conversion overhead, and quality impact need measurement.

Speculative decoding attacks the serial generation loop. A cheaper draft mechanism proposes several tokens, and the target model verifies them together. Exact speculative sampling uses an acceptance-and-correction procedure to preserve the target distribution; simply accepting plausible drafts does not provide that guarantee. Benefits depend on acceptance rate and draft/verification cost. [7]

## 8. Follow one request without an off-by-one error

This pseudocode shows the control flow for one request. It is deliberately API-independent and omits padding, scheduling, and cache allocation details.

```python
def generate(prompt_ids, max_new_tokens):
    if max_new_tokens <= 0:
        return []

    # All prompt positions are processed; only the final logits are needed.
    logits, cache = forward(prompt_ids, cache=None)
    token = select_token(logits[-1])
    output = [token]

    while len(output) < max_new_tokens and token != EOS:
        # Use this token's absolute position, not position zero.
        # Each layer appends its own K/V for this input token.
        logits, cache = forward([token], cache=cache)
        token = select_token(logits[-1])
        output.append(token)

    return output
```

`select_token` may choose the highest logit, or sample after temperature scaling and probability filtering. These rules affect output quality and reproducibility, but do not remove the need to process the selected token before predicting its successor.

For `N` generated tokens, the ordinary loop needs one prefill and `N − 1` subsequent decode passes. The first output token already comes from prefill. The final selected token need not be processed if generation ends there.

## 9. Measure the experience and the capacity separately

**Time to first token (TTFT)** captures how long the user waits before output begins. End-to-end TTFT can include queueing, tokenization, prompt processing, first-token selection, and transport. **Inter-token latency** measures gaps between subsequent tokens. **Throughput** measures how much work the service completes across requests.

For an illustrative request with TTFT of 300 ms, 100 output tokens, and an average subsequent token gap of 20 ms:

```text
total response time ≈ 300 + (100 − 1) × 20
                    = 2,280 ms
```

The 99 matters because the first token is already counted in TTFT. This example is arithmetic, not a benchmark.

When comparing serving configurations, record model revision, hardware, precision, prompt/output length distributions, concurrency, cache-hit rate, and sampling settings. Report latency percentiles and throughput under the same workload. A high tokens-per-second number can hide unacceptable queueing or streaming pauses.

If TTFT rises, inspect queueing and prefill. If token gaps rise with context length, inspect K/V traffic and attention. If concurrency causes memory failures, calculate cache capacity as well as weight capacity. If utilization is low, profile kernel sizes, launches, scheduling gaps, and communication before concluding that the GPU needs a larger batch.

## The model to keep in your head

**Prefill processes the known prompt and builds state. Decode processes a newly chosen token and extends that state. The KV cache preserves earlier work, but it still occupies memory and must be read.**

From there, the engineering questions become concrete: how much state does each request retain, how much data does each step move, and how many requests can share the expensive weight reads without violating latency targets?

## References

1. Ainslie et al. [GQA: Training Generalized Multi-Query Transformer Models from Multi-Head Checkpoints](https://arxiv.org/abs/2305.13245), 2023.
2. Su et al. [RoFormer: Enhanced Transformer with Rotary Position Embedding](https://arxiv.org/abs/2104.09864), 2021.
3. Hugging Face. [Caching: Transformers v4.52.2](https://huggingface.co/docs/transformers/v4.52.2/en/cache_explanation). Version-pinned explanation of cache mechanics.
4. NVIDIA. [H100 specifications](https://www.nvidia.com/en-us/data-center/h100/). Hardware example uses the SXM variant.
5. Dao et al. [FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness](https://arxiv.org/abs/2205.14135), 2022.
6. Kwon et al. [Efficient Memory Management for Large Language Model Serving with PagedAttention](https://arxiv.org/abs/2309.06180), 2023.
7. Leviathan et al. [Fast Inference from Transformers via Speculative Decoding](https://arxiv.org/abs/2211.17192), 2023 conference publication.

_Figures are original explanatory diagrams created for this post. All numerical examples are derived estimates unless explicitly identified as hardware specifications._
