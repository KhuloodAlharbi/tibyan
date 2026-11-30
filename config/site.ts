// Site-wide settings. Page text lives in messages/{en,ar}.json.
export const siteConfig = {
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  signInUrl: "/signin",
  registerUrl: "/register",

  links: {
    // TODO: public contact email. The "Contact us" button appears once set.
    email: "",
  },

  // TODO: regulations the AI review is based on (names only, no logos).
  // The "Assessed against" row stays hidden while this is empty.
  regulations: [] as string[],
};
