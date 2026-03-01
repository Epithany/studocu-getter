// Studocu Getter — content script
console.log("Studocu Getter — content script loaded");

function sanitizeFilename(name) {
   return (
      name
         .replace(/\s+/g, "_")
         .replace(/[^\w\-_.]/g, "")
         .slice(0, 120) || "studocu_document"
   );
}

function getDocumentTitle() {
   // Use meta title or fallback to pathname
   const title =
      document.querySelector('meta[property="og:title"]')?.content ||
      document.title ||
      window.location.pathname.split("/").filter(Boolean).pop() ||
      "studocu_document";
   return sanitizeFilename(title);
}

// Robust: try to infer basePrefix/baseSuffix (fast) — otherwise return direct page image URLs.
function extractImageData() {
   const pageNodes = Array.from(
      document.querySelectorAll("div[data-page-index]")
   );
   if (!pageNodes.length)
      throw new Error("No document page nodes found on this page.");

   // Try to find an image element with a src pattern
   const firstImg = pageNodes.map((n) => n.querySelector("img")).find(Boolean);

   // If we have a predictable URL pattern like .../bg<number>.png?..., capture prefix/suffix
   if (firstImg?.src) {
      const src = firstImg.src;
      // common pattern: ...(bg)(0001)(.png?...), or ...(page-)(1)(.png)
      const regexes = [
         /(.*?bg)(\d+)(\.\w+(?:\?.*)?)$/i,
         /(.*?page-?)(\d+)(\.\w+(?:\?.*)?)$/i,
         /(.*?\/)(\d+)(\.\w+(?:\?.*)?)$/i,
      ];

      for (const rx of regexes) {
         const m = src.match(rx);
         if (m) {
            const [, basePrefix, baseIndex, baseSuffix] = m;
            const totalPages = pageNodes.length;
            return {
               mode: "pattern",
               totalPages,
               basePrefix,
               baseSuffix,
               sampleIndex: Number(baseIndex),
               filename: getDocumentTitle(),
            };
         }
      }
   }

   // Fallback: build direct list of image URLs (slower but reliable)
   const pages = pageNodes.map((node, idx) => {
      const img = node.querySelector("img");
      return {
         pageNum: idx + 1,
         url: img?.src || img?.dataset?.src || null,
      };
   });

   if (pages.every((p) => p.url)) {
      return {
         mode: "list",
         pages,
         filename: getDocumentTitle(),
      };
   }

   throw new Error(
      "Unable to locate document images (unknown image URL pattern)."
   );
}

// Listen for popup messages
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
   if (request?.action === "downloadPDF") {
      try {
         const data = extractImageData();
         sendResponse({ success: true, data });
      } catch (err) {
         sendResponse({ success: false, error: err.message || String(err) });
      }
      return true; // keep channel open for async (MV3 compatibility)
   }
});

// Small tasteful on-page indicator
function showActivityBadge() {
   if (!window.location.href.includes("studocu.com/document")) return;

   if (document.getElementById("studocu-getter-badge")) return;

   const badge = document.createElement("div");
   badge.id = "studocu-getter-badge";
   Object.assign(badge.style, {
      position: "fixed",
      top: "18px",
      right: "18px",
      zIndex: 99999,
      padding: "8px 12px",
      borderRadius: "999px",
      fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, Arial",
      fontSize: "13px",
      color: "#0f172a",
      background:
         "linear-gradient(135deg, rgba(107,70,193,0.95), rgba(96,165,250,0.95))",
      boxShadow: "0 6px 18px rgba(11,12,14,0.35)",
      display: "flex",
      gap: "8px",
      alignItems: "center",
   });

   badge.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#ffffff" d="M12 2L3.5 20.29A1 1 0 004.38 22h15.24a1 1 0 00.88-1.71L12 2z"/>
    </svg>
    <strong style="color:white">Studocu Getter</strong>
  `;

   document.body.appendChild(badge);
   setTimeout(() => badge.remove(), 3000);
}

if (document.readyState === "loading") {
   document.addEventListener("DOMContentLoaded", showActivityBadge);
} else {
   showActivityBadge();
}
