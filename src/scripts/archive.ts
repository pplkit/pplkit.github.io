function initArchive() {
  const root = document.querySelector<HTMLElement>("#archive");
  const search = root?.querySelector<HTMLInputElement>("#search-posts");
  if (!root || !search) return;
  const size = Number(root.dataset.size);
  const rows = Array.from(
    root.querySelectorAll<HTMLAnchorElement>(".post-row"),
    link => {
      const tags: string[] = JSON.parse(link.dataset.tags ?? "[]");
      return {
        link,
        tags: tags.map(t => t.toLowerCase()),
        text: [link.title, ...tags, link.dataset.description]
          .join(" ")
          .toLowerCase(),
      };
    }
  );
  const topics = Array.from(
    root.querySelectorAll<HTMLButtonElement>("[data-topic]")
  );
  const [prev, next] =
    root.querySelectorAll<HTMLButtonElement>(".pager button");
  const empty = root.querySelector<HTMLElement>(".no-results")!;
  const params = new URLSearchParams(location.search);
  let page =
    Number.parseInt(params.get("page") ?? root.dataset.initial!, 10) || 1;
  let topic =
    topics.find(button => button.dataset.topic === params.get("topic"))?.dataset
      .topic ?? "";
  search.value = params.get("q") ?? "";
  const render = () => {
    const q = search.value.trim().toLowerCase();
    const matches = rows.filter(
      row =>
        (!topic || row.tags.includes(topic.toLowerCase())) &&
        row.text.includes(q)
    );
    const pages = Math.max(1, Math.ceil(matches.length / size));
    page = Math.min(Math.max(page, 1), pages);
    const start = (page - 1) * size;
    const state = new URLSearchParams();
    if (topic) state.set("topic", topic);
    if (q) state.set("q", search.value);
    if (page !== 1) state.set("page", String(page));
    const path = root.dataset.base + (state.size ? "?" + state : "");
    history.replaceState(history.state, "", path);
    state.set("from", "posts");
    rows.forEach(({ link }) => (link.hidden = true));
    for (const { link } of matches.slice(start, start + size)) {
      link.hidden = false;
      link.search = state.toString();
    }
    for (const button of topics)
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.topic === topic)
      );
    empty.hidden = matches.length !== 0;
    prev.disabled = page <= 1;
    next.disabled = page >= pages;
    root.querySelector(".pager span")!.textContent = page + " / " + pages;
    root.querySelector("#result-count")!.textContent =
      matches.length + (matches.length === 1 ? " post" : " posts");
  };
  function resetPage() {
    page = 1;
    render();
  }
  search.addEventListener("input", resetPage);
  topics.forEach(button =>
    button.addEventListener("click", () => {
      topic = button.dataset.topic ?? "";
      resetPage();
    })
  );
  root.querySelector("#clear-search")!.addEventListener("click", () => {
    search.value = "";
    resetPage();
    search.focus();
  });
  root.querySelector("#reset-results")!.addEventListener("click", () => {
    topic = "";
    search.value = "";
    resetPage();
    search.focus();
  });
  prev.addEventListener("click", () => {
    page--;
    render();
    if (prev.disabled) next.focus();
  });
  next.addEventListener("click", () => {
    page++;
    render();
    if (next.disabled) prev.focus();
  });
  if (location.hash === "#search-posts") search.focus();
  render();
  root.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: "instant",
  });
}
document.addEventListener("astro:page-load", initArchive);
