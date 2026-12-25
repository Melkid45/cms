// hero-v80 "Try on": the visitor's business name and niche on a sample website. Samples change by themselves
// until the visitor touches the block.
const MAX_NAME = 40;
export function mountTryWidgets(root: HTMLElement, signal: AbortSignal, { editing }: { editing: boolean }) {
  const undo: (() => void)[] = [];
  root.querySelectorAll<HTMLElement>("[data-hero-try]").forEach((block) => {
    const samples = [...block.querySelectorAll<HTMLElement>(".hero__sample")];
    const chipsBox = block.querySelector<HTMLElement>("[data-try-chips]");
    const input = block.querySelector<HTMLInputElement>("[data-try-name]");
    const link = block.querySelector<HTMLAnchorElement>("[data-try-order]");
    if (!samples.length || !chipsBox || !input) return;
    const names = samples.map((sample) => sample.querySelector<HTMLElement>(".hero__sample-name"));
    const own = names.map((name) => name?.textContent ?? "");
    const target = link?.getAttribute("href") ?? "";
    let current = 0;
    let timer = 0;
    const show = (index: number) => {
      current = index;
      block.dataset.active = String(index);
      samples.forEach((sample, i) => {
        sample.classList.add("is-ready");
        sample.classList.toggle("is-active", i === index);
        sample.setAttribute("aria-hidden", String(i !== index));
      });
      chips.forEach((chip, i) => chip.setAttribute("aria-pressed", String(i === index)));
    };
    const stop = () => window.clearInterval(timer);
    const chips = samples.map((sample, i) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "hero__try-chip";
      chip.textContent = sample.querySelector(".hero__sample-niche")?.textContent?.trim() || String(i + 1);
      chip.addEventListener("click", () => { stop(); show(i); }, { signal });
      chipsBox.append(chip);
      return chip;
    });
    input.setAttribute("aria-label", input.placeholder);
    input.addEventListener("input", () => {
      stop();
      const name = input.value.trim().slice(0, MAX_NAME);
      names.forEach((node, i) => node && (node.textContent = name || own[i]));
      // The order form starts with the same name (order-chat.tsx).
      if (link && target.startsWith("/order")) link.setAttribute("href", name ? `${target}#name=${encodeURIComponent(name)}` : target);
    }, { signal });
    input.addEventListener("keydown", (event) => { if (event.key === "Enter" && !editing) link?.click(); }, { signal });
    block.addEventListener("focusin", stop, { signal });
    show(0);
    if (!editing && samples.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      timer = window.setInterval(() => !document.hidden && show((current + 1) % samples.length), 3800);
    undo.push(() => {
      stop();
      chips.forEach((chip) => chip.remove());
      names.forEach((node, i) => node && (node.textContent = own[i]));
      samples.forEach((sample) => { sample.classList.remove("is-ready", "is-active"); sample.removeAttribute("aria-hidden"); });
      delete block.dataset.active;
    });
  });
  return () => undo.forEach((fn) => fn());
}
