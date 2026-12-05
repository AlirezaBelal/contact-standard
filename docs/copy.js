"use strict";

const copyStatus = document.getElementById("copy-status");
for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const commands = document.getElementById(button.dataset.copy).textContent;
    try {
      await navigator.clipboard.writeText(commands);
      copyStatus.textContent = "دستورات کپی شدند.";
    } catch {
      copyStatus.textContent = "کپی خودکار ممکن نیست. متن دستورات را انتخاب و کپی کنید.";
    }
  });
}
