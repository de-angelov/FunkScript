(() => {
  const setup = () => {
    const dialog = document.querySelector("site-search dialog");
    if (!(dialog instanceof HTMLDialogElement)) return;
    const openButton = dialog
      .closest("site-search")
      ?.querySelector("button[data-open-modal]");
    let returnFocus = null;

    window.addEventListener(
      "keydown",
      (event) => {
        if (
          !(event.metaKey || event.ctrlKey) ||
          event.key.toLowerCase() !== "k" ||
          dialog.open
        ) {
          return;
        }
        const active = document.activeElement;
        returnFocus =
          active instanceof HTMLElement &&
          active !== document.body &&
          active !== document.documentElement
            ? active
            : openButton instanceof HTMLElement
              ? openButton
              : null;
      },
      true,
    );

    dialog.addEventListener("close", () => {
      const target =
        returnFocus instanceof HTMLElement && returnFocus.isConnected
          ? returnFocus
          : openButton;
      returnFocus = null;
      requestAnimationFrame(() => {
        if (target instanceof HTMLElement) target.focus();
      });
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setup, { once: true });
  } else {
    setup();
  }
})();
