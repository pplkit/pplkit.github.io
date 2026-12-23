const reduced = matchMedia("(prefers-reduced-motion: reduce)");

// Each page owns its observers and timers, including after Astro navigation.
function run() {
  const controller = new AbortController();
  const { signal } = controller;
  document.addEventListener("astro:before-swap", () => controller.abort(), {
    once: true,
  });
  const article = document.querySelector("#article");
  if (article) {
    const bar = document.createElement("div");
    bar.id = "reading-progress";
    document.body.appendChild(bar);
    const update = () => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      bar.style.width =
        Math.min(100, max > 0 ? (h.scrollTop / max) * 100 : 0) + "%";
    };
    addEventListener("scroll", update, { passive: true, signal });
    addEventListener("resize", update, { signal });
    update();
  }
  if (reduced.matches) return;
  const logo = document.querySelector<HTMLElement>(".brand");
  const photo = logo?.querySelector("img");
  const turn = () => {
    if (!photo || reduced.matches || photo.getAnimations().length) return;
    photo.animate(
      [{ rotate: "0deg" }, { rotate: "30deg" }, { rotate: "0deg" }],
      { duration: 960, easing: "ease-in-out" }
    );
  };
  turn();
  for (const event of ["pointerenter", "focus", "pointerdown"])
    logo?.addEventListener(event, turn);
  document
    .querySelector(".portrait img")
    ?.animate(
      [
        { transform: "translateY(6px) rotate(-7deg)" },
        { transform: "translateY(-5px) rotate(3deg)" },
        { transform: "none" },
      ],
      { duration: 980, easing: "ease-out" }
    );

  const observer = new IntersectionObserver(
    entries => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
    },
    { rootMargin: "0px 0px 40px" }
  );
  document
    .querySelectorAll(
      "#article pre,#article blockquote,#article img,#article figure,.post-row"
    )
    .forEach(el => {
      if (el.getBoundingClientRect().top > innerHeight) {
        el.classList.add("reveal");
        observer.observe(el);
      }
    });
  signal.addEventListener("abort", () => observer.disconnect());
  // Reserve every line's final width and expose the whole greeting to screen readers.
  const letters: HTMLElement[] = [];
  document
    .querySelectorAll<HTMLElement>(".home .greeting [data-type]")
    .forEach(line => {
      const text = line.textContent?.trim() ?? "";
      line.replaceChildren();
      const spoken = document.createElement("span");
      spoken.className = "sr-only";
      spoken.textContent = text;
      line.append(spoken);
      for (const char of text) {
        const glyph = document.createElement("span");
        glyph.setAttribute("aria-hidden", "true");
        glyph.textContent = char;
        glyph.style.visibility = "hidden";
        line.append(glyph);
        letters.push(glyph);
      }
    });
  const greetingLength = document.querySelector(".home .greeting h1 .sr-only")
    ?.textContent?.length;
  let i = 0;
  let timer: number;
  const type = () => {
    letters[i - 1]?.classList.remove("typing");
    if (!letters[i]) return;
    if (reduced.matches) {
      letters.forEach(el => (el.style.visibility = "visible"));
      return;
    }
    letters[i].style.visibility = "visible";
    letters[i].classList.add("typing");
    i++;
    timer = window.setTimeout(type, i === greetingLength ? 180 : 34);
  };
  if (letters.length) timer = window.setTimeout(type, 200);
  signal.addEventListener("abort", () => clearTimeout(timer));
}
document.addEventListener("astro:page-load", run);
