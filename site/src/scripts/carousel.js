// Manual switching for the home page carousel. Without this script the
// carousel still rotates with CSS alone.
(() => {
  const setup = () => {
    const carousel = document.querySelector(".funk-carousel");
    if (!carousel) return;
    const slides = [...carousel.querySelectorAll(":scope > .funk-slide")];
    const dots = [...carousel.querySelectorAll(".funk-dots button")];

    const show = (index) => {
      carousel.classList.add("is-manual");
      slides.forEach((slide, i) =>
        slide.classList.toggle("is-active", i === index),
      );
      dots.forEach((dot, i) => {
        dot.classList.toggle("is-active", i === index);
        dot.setAttribute("aria-current", String(i === index));
      });
    };

    dots.forEach((dot, i) => dot.addEventListener("click", () => show(i)));

    carousel.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const current = slides.findIndex((slide) =>
        slide.classList.contains("is-active"),
      );
      const from = current === -1 ? 0 : current;
      const step = event.key === "ArrowRight" ? 1 : -1;
      show((from + step + slides.length) % slides.length);
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setup);
  } else {
    setup();
  }
})();
