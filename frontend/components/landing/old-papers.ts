/**
 * Scans of real old pages, from Wikimedia Commons. All are in the public
 * domain, with no credit needed. Trimmed, shrunk and slightly warmed.
 *
 * law-66, 70, 74, 80   File:Mecelle-i ahkâm-i adliye - 1300.pdf
 * law-42, 48, 56       File:Mecelle-yi ahkâm-i adliye - 1305.pdf
 * umm-alqura-1924      File:جريدة أم القرى العدد 1.pdf
 * contract-1863        File:1863 marché de briques.JPG
 * contract-1749        File:Jacques-Armand Dupin de Chenonceaux (1727-1767)
 *                      contrat 1749 (page 02).jpg
 * letter-1893          File:Bill of lading for shipping exhibit coins (IA
 *                      billladingforshippingexhibitcoins18931122).pdf
 * letter-1909          File:1909-12-03 J. C. König & Ebhardt Briefbogen
 *                      Waldemar Pruss …, Hannover Strangriede 54.jpg
 */

export interface Paper {
  src: string;
  /** Width over height */
  ratio: number;
  /** One line to mark, as shares (0 to 1) of the page */
  mark: { x: number; y: number; width: number };
}

const paper = (
  name: string,
  width: number,
  height: number,
  x: number,
  y: number,
  end: number,
): Paper => ({
  src: `/papers/${name}.webp`,
  ratio: width / height,
  mark: { x, y, width: end - x },
});

// Mixed, so neighbours never look alike.
const PAPERS = [
  paper("law-66", 371, 600, 0.09, 0.452, 0.9),
  paper("contract-1863", 419, 600, 0.1, 0.228, 0.9),
  paper("law-48", 376, 600, 0.05, 0.158, 0.93),
  // Has a verse on it: keep it off the places in GAPS and UNSURE.
  paper("umm-alqura-1924", 427, 600, 0.1, 0.338, 0.43),
  paper("letter-1893", 450, 558, 0.1, 0.38, 0.93),
  paper("law-70", 374, 600, 0.09, 0.173, 0.9),
  paper("law-56", 376, 600, 0.07, 0.766, 0.93),
  paper("contract-1749", 402, 600, 0.26, 0.37, 0.97),
  paper("law-74", 371, 600, 0.09, 0.3, 0.9),
  paper("letter-1909", 450, 556, 0.27, 0.568, 0.94),
  paper("law-42", 376, 600, 0.06, 0.17, 0.93),
  paper("law-80", 371, 600, 0.09, 0.221, 0.9),
];

/** Resolves once they can be shown without a flash. */
export async function loadPapers(): Promise<Paper[]> {
  const loaded = await Promise.all(
    PAPERS.map(async (page) => {
      const image = new Image();
      image.src = page.src;
      return image.decode().then(
        () => page,
        () => null,
      );
    }),
  );
  return loaded.filter((page) => page !== null);
}
