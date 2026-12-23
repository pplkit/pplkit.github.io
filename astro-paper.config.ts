import { defineAstroPaperConfig } from "./src/types/config";

export default defineAstroPaperConfig({
  site: {
    url: "https://pplkit.github.io/",
    title: "Pulkit",
    description: "Engineering notes, debugging stories and TILs by Pulkit.",
    author: "Pulkit",
    profile: "https://github.com/pplkit",
    ogImage: "default-og.jpg",
    lang: "en",
    timezone: "Asia/Kolkata",
    dir: "ltr",
  },
  posts: {
    perPage: 5,
    perIndex: 4,
  },
  features: {
    lightAndDarkMode: true,
    dynamicOgImage: true,
    showArchives: true,
    showBackButton: true,
    editPost: {
      enabled: true,
      url: "https://github.com/pplkit/pplkit.github.io/edit/main/",
    },
    search: "pagefind",
    toc: true,
  },
  socials: [
    { name: "github", url: "https://github.com/pplkit" },
    { name: "linkedin", url: "https://www.linkedin.com/in/pplkit/" },
    { name: "mail",   url: "mailto:1729.pulkit@gmail.com" },
  ],
  shareLinks: [
    { name:"linkedin", url:"https://www.linkedin.com/sharing/share-offsite/?url=", linkTitle:"Share on LinkedIn" },
    { name:"x", url:"https://x.com/intent/post?url=" },
    { name:"reddit", url:"https://www.reddit.com/submit?url=" },
    { name:"hackernews", url:"https://news.ycombinator.com/submitlink?u=", linkTitle:"Share on Hacker News" },
    { name:"mail", url:"mailto:?body=" },
  ],
});
