// the privacy policy and the terms, as data so the page, its prerendered html and its markdown copy share one text
// every statement here is checked against the code; change them together

export type LegalId = "privacy" | "terms";

/** a paragraph, or a list; [words](href) inside the text becomes a link */
export type Block = string | { list: string[] };

export interface LegalSection {
  id: string;
  title: string;
  body: Block[];
}

export interface LegalDoc {
  id: LegalId;
  path: string;
  title: string;
  h1: string;
  lede: string;
  description: string;
  /** shown above the sections, as a plain-language summary */
  summary: string[];
  sections: LegalSection[];
}

export const LEGAL_UPDATED = "7 December 2026";
export const LEGAL_UPDATED_ISO = "2026-12-07";

const OWNER = "Emanuele Faraci";
const EMAIL = "hey@emanuelefaraci.com";
const MAIL = `[${EMAIL}](mailto:${EMAIL})`;

const PRIVACY: LegalDoc = {
  id: "privacy",
  path: "/privacy",
  title: "Privacy policy | AllConverter",
  h1: "Privacy policy",
  lede: "What happens to your files and your data when you use AllConverter, written to be read.",
  description:
    "How AllConverter handles your files and data: most tools run on your device, server conversions are deleted right after, no cookies, no analytics, no tracking. Your rights under the GDPR.",
  summary: [
    "Most tools run entirely in your browser. Those files are never uploaded and we never see them.",
    "A few conversions need the server. The file is used only to make the result, and is deleted as soon as your browser has it, or within about two hours at the latest.",
    "No account, no cookies, no analytics, no advertising, no tracking, and nothing loaded from other companies' servers.",
    "Your preferences, a short history and the project open in each editor are saved in your own browser, and you can clear them at any time.",
  ],
  sections: [
    {
      id: "controller",
      title: "Who is responsible",
      body: [
        `AllConverter is a free, non-commercial project run by ${OWNER}, a private individual in Italy, who is the data controller under the General Data Protection Regulation (EU) 2016/679 (GDPR). For anything about your data, write to ${MAIL}. No data protection officer has been appointed, because the law does not require one for a project like this.`,
      ],
    },
    {
      id: "device",
      title: "Files handled on your device",
      body: [
        "Most of AllConverter runs inside your browser: converting images, video, audio and spreadsheets, compressing files, the image and video editors, the mockup studio, almost every PDF tool, background and noise removal, PDF translation and summaries. These files are read and written by your own device and are never sent to us or to anyone else.",
        "The AI models and language models these tools use are downloaded from this website and kept in your browser, so the work happens offline once they are there.",
        "When you record a clip or scan a document, your browser asks for permission to use the camera or microphone. The picture and sound are processed on your device only, and stop as soon as you close the recorder or the scanner.",
        "Summaries use the AI model built into some browsers, such as Chrome and Edge. Your browser may download that model from its maker the first time, under the browser's own terms. The document itself is not sent anywhere.",
      ],
    },
    {
      id: "server",
      title: "Files sent to the server",
      body: [
        "Some conversions cannot be done in a browser, so the file goes to our server:",
        {
          list: [
            "office documents to PDF, such as Word, PowerPoint, Excel, OpenDocument, Markdown or HTML, and PDF to editable Word",
            "PDF text recognition (OCR), password protection, unlocking, and compressing a password-protected PDF",
            "formats your browser cannot read or write, such as some older video, audio and image formats; the page then sends the same conversion to the server",
          ],
        },
        "What is sent: the file, its name, the format you chose and the options you set. For password protection or unlocking, the password you type is sent with the file.",
        "How it travels: the file is encrypted (HTTPS) on its way to us and passes through Cloudflare's network, which sits in front of the website (see [who else receives data](#recipients)). Cloudflare forwards it to our server and to your browser without keeping it, and the result is marked so that it is never cached.",
        "Why, and on what legal basis: only to make the result you asked for, which is the service described in our [terms](/terms) (Article 6(1)(b) GDPR). Nobody opens or reads your files. They are not copied, analysed, shared, or used to train anything.",
        "How long: the original file is deleted as soon as the conversion finishes. The result, the file name, the options and any password are deleted as soon as your browser has downloaded the result. If that never happens, for example because you closed the tab, an automatic clean-up removes everything left within about two hours.",
        "You decide: the switch \"Use the server when needed\", in the settings at the top of every page or in the menu on a phone, turns the server off, and then no file ever leaves your device. Conversions that need the server are then not available.",
        "If a file contains other people's personal data, you are responsible for having the right to process it. We only handle it on your behalf, for the time described above.",
      ],
    },
    {
      id: "visits",
      title: "Data collected when you visit",
      body: [
        "Like any website, your browser sends technical data with every request: your IP address, the address of the page, the time, and the browser's name and version. This is how:",
        {
          list: [
            "Cloudflare, which sits in front of the website, receives these requests to deliver the site quickly and to protect it from attacks. It keeps this data for a limited time under its own policy.",
            "Our server counts how many conversions each IP address starts, to stop abuse. The count is kept in memory for about a minute and is never written to disk.",
            "Our server's logs record errors only. They do not contain IP addresses or the names or contents of your files.",
          ],
        },
        "The legal basis is our legitimate interest in running a secure and working website (Article 6(1)(f) GDPR). You can object at any time; see [your rights](#rights).",
        "There are no cookies, no analytics, no advertising and no tracking of any kind. The site loads nothing from other companies: fonts, scripts and models all come from this website, and its security settings block anything else.",
      ],
    },
    {
      id: "browser",
      title: "What is saved in your browser",
      body: [
        "To remember your choices, the site saves a few things in your browser's own storage. They stay on your device, are never sent to us, and you can remove them whenever you want:",
        {
          list: [
            "your settings: light or dark theme, whether the server may be used, the background removal quality, and timeline snapping in the video editor",
            "the list of your last 12 conversions (file name, format and time), which you can clear with \"Clear\" under the list",
            "signatures you choose to save in the PDF signer, which you can delete there",
            "angles you save in the mockup studio",
            "the project open in the image editor, the video editor and the mockup studio, with copies of its files, so reloading the page or coming back later does not lose your work; it is replaced by your next project and removed when you close the editor or start over",
            "the AI and language models, and the site's own files so it opens offline",
            "very large results while you work on them; leftovers from closed tabs are removed on your next visit",
          ],
        },
        "These are needed for features you ask for, so no consent banner is required (Article 122 of the Italian Privacy Code and Article 5(3) of the ePrivacy Directive). To remove everything at once, clear the site's data in your browser settings.",
      ],
    },
    {
      id: "recipients",
      title: "Who else receives data",
      body: [
        "Two companies process data for us, under data processing agreements as required by Article 28 GDPR:",
        {
          list: [
            "[Cloudflare, Inc.](https://www.cloudflare.com/privacypolicy/), United States, which delivers and protects the website: the technical data described above, and the files sent to the server and their results while they pass through its network",
            "a hosting provider in the European Union, whose servers run the website and the conversions (the files sent to the server)",
          ],
        },
        "Nothing is sold, rented or shared with anyone else. Data is only disclosed to authorities when the law requires it.",
      ],
    },
    {
      id: "transfers",
      title: "Transfers outside the European Union",
      body: [
        "Cloudflare is based in the United States and may process the technical data of your visit, and the files passing through its network, there or in other countries where it has servers. It is certified under the EU-U.S. Data Privacy Framework, which the European Commission has found to give adequate protection (Article 45 GDPR), and its [data processing agreement](https://www.cloudflare.com/cloudflare-customer-dpa/) also includes the European Commission's standard contractual clauses (Article 46 GDPR). Files sent for conversion are converted and stored only on our server in the European Union.",
      ],
    },
    {
      id: "rights",
      title: "Your rights",
      body: [
        "Under Articles 15 to 22 GDPR you can ask to access the data we hold about you, to correct it, to delete it, to restrict its use, to receive it in a portable format, and you can object to processing based on our legitimate interest. Write to " +
          MAIL +
          ". You will get an answer within one month.",
        "Because there are no accounts and files are deleted within hours, in most cases we hold nothing that could be linked to you. If so, we will tell you (Article 11 GDPR).",
        "You also have the right to complain to a supervisory authority, in Italy the [Garante per la protezione dei dati personali](https://www.garanteprivacy.it), or the one in the EU country where you live or work.",
        "No decision about you is made by automated means, and no profile of you is built.",
      ],
    },
    {
      id: "security",
      title: "Security",
      body: [
        "All traffic is encrypted with HTTPS. Each server conversion gets a random secret that only your browser knows, and without it the file and the result cannot be reached. Conversions run in isolated worker processes, and the site's security headers stop other websites from loading or framing it.",
      ],
    },
    {
      id: "children",
      title: "Children",
      body: ["AllConverter does not ask for anyone's age or identity and is not designed to collect data from children."],
    },
    {
      id: "changes",
      title: "Changes to this policy",
      body: [
        `If the way the site handles data changes, this page will be updated and the date below will change. This version is valid from ${LEGAL_UPDATED}.`,
      ],
    },
  ],
};

const TERMS: LegalDoc = {
  id: "terms",
  path: "/terms",
  title: "Terms of use | AllConverter",
  h1: "Terms of use",
  lede: "The rules for using AllConverter. Short, because the service is free and asks nothing of you.",
  description:
    "The terms of use of AllConverter: a free service with no account, your responsibility for the files you use, results provided as they are, and Italian law.",
  summary: [
    "AllConverter is free, needs no account and has no paid plan.",
    "Your files stay yours. Use only files you have the right to use.",
    "Results are provided as they are: check them, and keep your originals.",
  ],
  sections: [
    {
      id: "service",
      title: "The service",
      body: [
        `AllConverter is a free, non-commercial website by ${OWNER}, Italy (contact: ${MAIL}). By using it you accept these terms. If you do not, please do not use it.`,
        "It converts, compresses and edits files, and makes mockups. There is no account and no payment. It may change, gain or lose features, or stop, at any time and without notice.",
        "To keep it working for everyone, the server has a file size limit, which the page tells you about before sending a file, and accepts a limited number of conversions per minute from the same address.",
      ],
    },
    {
      id: "files",
      title: "Your files",
      body: [
        "You keep every right to your files and to the results. We claim none. Files sent to the server are used only to make the result you asked for and are then deleted, as described in the [privacy policy](/privacy).",
        "You may only use files you have the right to use, and you are responsible for their content and for what you do with the results. You may not use the service for files whose content is illegal, such as material that infringes someone else's copyright or rights, malware, or content that harms minors.",
      ],
    },
    {
      id: "use",
      title: "Fair use",
      body: [
        "Do not misuse the service. In particular, do not:",
        {
          list: [
            "attack, overload or try to break into the website or the server",
            "get around the size and rate limits, or use the server through scripts or other websites as if it were your own conversion service",
            "use the service to break the law or someone else's rights",
          ],
        },
        "Access may be blocked for anyone who does.",
      ],
    },
    {
      id: "results",
      title: "Results",
      body: [
        "Converting between formats can change layout, fonts, quality or metadata, and some content may not carry over. Always check the result before you rely on it, and keep your original files.",
        "Check redacted, protected or signed PDFs carefully before you share them. Summaries, translations, text recognition and background removal are made by AI models and can be wrong.",
      ],
    },
    {
      id: "mockups",
      title: "Mockups and third-party content",
      body: [
        "The 3D device models are made by independent artists and published under the Creative Commons Attribution 4.0 licence. The [credits page](/credits) names each author and source. AllConverter is not affiliated with Apple Inc.; Apple and its product names are trademarks of Apple Inc. When you publish a mockup, it is your responsibility to use other companies' products and names in line with their rules.",
      ],
    },
    {
      id: "source",
      title: "Open source",
      body: [
        "The source code of AllConverter is published under the MIT licence on [GitHub](https://github.com/emqnuele/allconverter). These terms are about using this website, not the code. The libraries, models and fonts it uses keep their own licences, listed on the [credits page](/credits).",
      ],
    },
    {
      id: "warranty",
      title: "No warranty",
      body: [
        "The service is provided free of charge, as it is and as available, without any guarantee that it is always reachable, free of errors, or suited to a particular purpose.",
        "Projects the editors save in your browser are a convenience, not a backup: the browser may remove them, for example when your device runs low on space or you clear the site's data. Export what you want to keep.",
      ],
    },
    {
      id: "liability",
      title: "Liability",
      body: [
        "As far as the law allows, the author is not liable for damage arising from the use of the service or from being unable to use it, including the loss of files or data. This does not limit liability for intent or gross negligence (Article 1229 of the Italian Civil Code), nor any right you have as a consumer that the law does not allow to be waived.",
      ],
    },
    {
      id: "changes",
      title: "Changes to these terms",
      body: [
        `These terms may be updated; the version on this page always applies, and the date below shows when it last changed. This version is valid from ${LEGAL_UPDATED}.`,
      ],
    },
    {
      id: "law",
      title: "Law and disputes",
      body: [
        "These terms are governed by Italian law. If you are a consumer, you keep the protection of the mandatory rules of the country where you live, and you may bring a dispute before the courts of your place of residence.",
        `Before anything else, write to ${MAIL}: most problems are solved faster that way.`,
      ],
    },
  ],
};

export const LEGAL: Record<LegalId, LegalDoc> = { privacy: PRIVACY, terms: TERMS };
export const findLegal = (path: string): LegalDoc | null => Object.values(LEGAL).find((d) => d.path === path) ?? null;
