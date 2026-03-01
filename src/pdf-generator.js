/* Simple PDF / image helpers for popup
   - SimplePDFGenerator: builds a printable HTML (A4 friendly) and opens print dialog
   - ImageDownloader: downloads individual PNGs sequentially (safe, no libs)
*/

class SimplePDFGenerator {
   constructor() {
      this.pages = [];
   }

   addPage(canvas) {
      this.pages.push({
         imageData: canvas.toDataURL("image/jpeg", 0.9),
         width: canvas.width,
         height: canvas.height,
      });
   }

   generatePDF(filename = "studocu.pdf") {
      // Construct a printable HTML where each image occupies a full page.
      const pageHtml = this.pages
         .map(
            (p) => `
      <div class="sg-page">
        <img src="${p.imageData}" alt="page" />
      </div>`
         )
         .join("");

      const html = `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${filename}</title>
          <style>
            html,body { margin:0; height:100%; background:#111827; }
            .sg-page { page-break-after: always; display:flex; align-items:center; justify-content:center; height:297mm; width:210mm; box-sizing:border-box; padding:0; }
            .sg-page img { max-width:100%; max-height:100%; object-fit:contain; }
            @page { size: A4; margin: 0; }
          </style>
        </head>
        <body>
          ${pageHtml}
        </body>
      </html>
    `;

      const blob = new Blob([html], { type: "text/html" });
      const url = URL.createObjectURL(blob);
      const w = window.open(url, "_blank");
      if (!w) {
         // popup blocked — fallback: download the HTML file
         const link = document.createElement("a");
         link.href = url;
         link.download = `${filename.replace(/\.pdf$/, "")}.html`;
         document.body.appendChild(link);
         link.click();
         link.remove();
         URL.revokeObjectURL(url);
         return;
      }

      w.onload = () => {
         // Give browser a breath to render images
         setTimeout(() => {
            try {
               w.print();
            } catch (e) {
               console.warn("Print failed:", e);
            }
            URL.revokeObjectURL(url);
         }, 800);
      };
   }
}

class ImageDownloader {
   constructor() {
      this.images = [];
   }

   addImage(canvas, pageNumber) {
      this.images.push({
         canvas,
         pageNumber,
         dataURL: canvas.toDataURL("image/png"),
      });
   }

   async downloadAsImages(filenameBase = "studocu_document") {
      for (const img of this.images) {
         const link = document.createElement("a");
         link.href = img.dataURL;
         // use decimal page numbers for readability
         link.download = `${filenameBase}_page_${String(
            img.pageNumber
         ).padStart(3, "0")}.png`;
         document.body.appendChild(link);
         link.click();
         document.body.removeChild(link);
         // gentle delay to avoid blocking the browser
         await new Promise((r) => setTimeout(r, 120));
      }
   }
}

window.SimplePDFGenerator = SimplePDFGenerator;
window.ImageDownloader = ImageDownloader;
