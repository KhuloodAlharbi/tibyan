export const siteConfig = {
  name: "TIBYAN",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  signInUrl: "/signin",
  registerUrl: "/register",
  description:
    "AI regulatory assessment for bank requests. TIBYAN checks outsourcing and new-product requests against the regulations, cites every finding, and leaves the decision to your compliance officer.",

  /** Landing page anchors used by the navbar and footer */
  nav: [
    { text: "How it works", href: "#how-it-works" },
    { text: "Features", href: "#features" },
    { text: "About", href: "#about" },
    { text: "Contact", href: "#contact" },
  ],

  links: {
    // TODO: real contact address
    email: "",
  },

  /**
   * Regulations shown in the "regulations covered" row (text only, no official logos).
   * TODO: replace with the exact list the AI review is grounded on.
   */
  regulations: [] as string[],
};

export type SiteConfig = typeof siteConfig;
