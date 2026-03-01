let isDownloading = false;

const els = {
   status: document.getElementById("status"),
   progressContainer: document.getElementById("progressContainer"),
   progressBar: document.getElementById("progressBar"),
   progressText: document.getElementById("progressText"),
   methodText: document.getElementById("methodText"),
   downloadBtn: document.getElementById("downloadBtn"),
};

function setStatus(text, mute = false) {
   els.status.textContent = text;
   els.progressText.style.opacity = mute ? "0.7" : "1.0";
}

function setProgress(percent, text = "") {
   els.progressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
   els.progressContainer.style.display = percent >= 0 ? "block" : "none";
   els.progressText.textContent = text;
}

document.addEventListener("DOMContentLoaded", () => {
   setStatus("Ready — Studocu Getter");
   setProgress(-1);
});

async function downloadImagesFromPattern(
   basePrefix,
   baseSuffix,
   totalPages,
   onProgress
) {
   const images = [];
   const concurrency = 3;

   for (let i = 1; i <= totalPages; i += concurrency) {
      const batch = await Promise.allSettled(
         Array.from(
            { length: Math.min(concurrency, totalPages - i + 1) },
            (_, j) => {
               const pageNumber = i + j;
               const decimalUrl = `${basePrefix}${pageNumber}${baseSuffix}`;
               const hexUrl = `${basePrefix}${pageNumber.toString(
                  16
               )}${baseSuffix}`;
               return downloadSingleImageWithFallback(
                  decimalUrl,
                  hexUrl,
                  pageNumber
               );
            }
         )
      );

      batch.forEach((r) => {
         if (r.status === "fulfilled" && r.value) images.push(r.value);
      });

      if (onProgress)
         onProgress(Math.min(images.length, totalPages), totalPages);
   }

   return images;
}

async function downloadSingleImageWithFallback(urlA, urlB, pageNum) {
   try {
      const res = await fetch(urlA);
      if (res.ok) return blobToCanvas(await res.blob(), pageNum);
   } catch (e) {}

   try {
      const res = await fetch(urlB);
      if (res.ok) return blobToCanvas(await res.blob(), pageNum);
   } catch (e) {}

   return null;
}

async function downloadListOfImages(pagesList, onProgress) {
   const images = [];
   for (let i = 0; i < pagesList.length; i++) {
      const p = pagesList[i];
      try {
         const res = await fetch(p.url);
         if (!res.ok) throw new Error(`HTTP ${res.status}`);
         const blob = await res.blob();
         images.push(await blobToCanvas(blob, p.pageNum || i + 1));
      } catch (e) {
         console.warn("page failed:", p, e);
      }
      if (onProgress) onProgress(i + 1, pagesList.length);
   }
   return images;
}

function blobToCanvas(blob, pageNum) {
   return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(blob);

      img.onload = () => {
         try {
            const canvas = document.createElement("canvas");
            canvas.width = img.naturalWidth || img.width;
            canvas.height = img.naturalHeight || img.height;
            canvas.getContext("2d").drawImage(img, 0, 0);
            URL.revokeObjectURL(url);
            resolve({ canvas, pageNum });
         } catch (e) {
            URL.revokeObjectURL(url);
            reject(e);
         }
      };

      img.onerror = (e) => {
         URL.revokeObjectURL(url);
         reject(e);
      };

      img.src = url;
   });
}

function createFilename(base) {
   const ts = new Date().toISOString().replace(/[:.]/g, "-");
   return `${base}_${ts}.pdf`;
}

els.downloadBtn.addEventListener("click", async () => {
   if (isDownloading) return;
   isDownloading = true;
   els.downloadBtn.disabled = true;
   els.downloadBtn.textContent = "Working…";
   setStatus("Analyzing page...");
   setProgress(0, "Starting");

   try {
      const [tab] = await chrome.tabs.query({
         active: true,
         currentWindow: true,
      });
      if (!tab?.url || !tab.url.includes("studocu.com")) {
         throw new Error("Open a Studocu document page and try again.");
      }

      const response = await chrome.tabs.sendMessage(tab.id, {
         action: "downloadPDF",
      });
      if (!response?.success)
         throw new Error(response?.error || "Failed to read page.");

      const data = response.data;
      let images = [];

      setStatus("Downloading images...");

      if (data.mode === "pattern") {
         const { basePrefix, baseSuffix, totalPages } = data;
         images = await downloadImagesFromPattern(
            basePrefix,
            baseSuffix,
            totalPages,
            (c, t) => {
               setProgress(Math.round((c / t) * 100), `Downloading ${c}/${t}`);
            }
         );
      } else if (data.mode === "list") {
         images = await downloadListOfImages(data.pages, (c, t) => {
            setProgress(Math.round((c / t) * 100), `Downloading ${c}/${t}`);
         });
      } else {
         throw new Error("Unknown image data format.");
      }

      if (!images.length) throw new Error("No pages downloaded successfully.");

      setStatus("Rendering PDF...");
      setProgress(100, "Rendering");

      const filename = createFilename(data.filename || "studocu_document");

      images.sort((a, b) => a.pageNum - b.pageNum);

      if (window.SimplePDFGenerator) {
         const pdfGen = new SimplePDFGenerator();
         images.forEach((img) => pdfGen.addPage(img.canvas));
         pdfGen.generatePDF(filename);
         setStatus(`Done — ${images.length} pages processed`);
         els.methodText.textContent = "Method: HTML print (open print dialog)";
      } else if (window.ImageDownloader) {
         const imgDl = new ImageDownloader();
         images.forEach((img) => imgDl.addImage(img.canvas, img.pageNum));
         imgDl.downloadAsImages(filename.replace(/\.pdf$/, ""));
         setStatus(`Images downloaded — ${images.length} pages`);
         els.methodText.textContent = "Method: Individual PNGs";
      } else {
         const w = window.open();
         w.document.body.appendChild(images[0].canvas);
         setStatus(`Partial fallback — opened first page in new tab`);
         els.methodText.textContent = "Method: Fallback - open canvas";
      }
   } catch (err) {
      console.error(err);
      setStatus("Error: " + (err.message || String(err)), true);
      els.progressText.textContent = "Open devtools on the page for more info.";
   } finally {
      isDownloading = false;
      els.downloadBtn.disabled = false;
      els.downloadBtn.textContent = "Download as PDF";
      setTimeout(() => setProgress(-1), 2000);
   }
});
