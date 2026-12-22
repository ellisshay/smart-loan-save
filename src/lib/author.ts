// Shared author identity for articles and the about page.
// One place for the name, the profile URL, the topic based job title and the about text,
// so the visible signature and the structured data always say the same thing.

export const AUTHOR_NAME = "שי אליס";
export const AUTHOR_URL = "https://shayellis.co.il/";

/** Main subject of an article. Decides the professional description in the signature. */
export type AuthorTopic = "marketing" | "finance" | "realEstate" | "business" | "tech";

export const AUTHOR_ROLES: Record<AuthorTopic, string> = {
  marketing: "מומחה לשיווק דיגיטלי וקידום אתרים",
  finance: "יועץ עסקי ופיננסי",
  realEstate: "יזם ומשקיע נדל״ן",
  business: "יזם ויועץ עסקי",
  tech: "יזם ויועץ לשיווק, טכנולוגיה ואוטומציה עסקית",
};

export const AUTHOR_TOPICS = Object.keys(AUTHOR_ROLES) as AuthorTopic[];

/** Names that refer to Shay. Any other author keeps its own attribution and gets no Shay signature. */
const SHAY_NAMES = new Set(["שי אליס", "Shay Ellis"]);
export const isShay = (name?: string | null) => !name || SHAY_NAMES.has(name.trim());

/** EASY MORTE articles are about mortgages and financial decisions unless an article says otherwise. */
export function authorTopicFor(article: { authorTopic?: string }): AuthorTopic {
  return article.authorTopic && article.authorTopic in AUTHOR_ROLES ? (article.authorTopic as AuthorTopic) : "finance";
}

/** schema.org Person matching the visible signature. */
export function authorJsonLd(topic: AuthorTopic) {
  return { "@type": "Person", name: AUTHOR_NAME, url: AUTHOR_URL, jobTitle: AUTHOR_ROLES[topic] };
}

/** About text, EASY MORTE version (finance, financing and economic decisions). */
export const ABOUT_SHAY: string[] = [
  "אני שי אליס, יזם ויועץ עסקי ופיננסי, המשלב ניסיון מעשי ביזמות, נדל״ן, שיווק ופיתוח מיזמים דיגיטליים. אני בעל תואר ראשון במנהל עסקים בהתמחות בשיווק ומערכות מידע, ולצד ההשכלה צברתי ידע וניסיון בתחומי הפיננסים, השקעות הנדל״ן, השיווק הדיגיטלי וניהול המוצר.",
  "החיבור בין התחומים מאפשר לי לבחון החלטה פיננסית מכמה כיוונים: להבין את המספרים ואת הסיכונים, לבדוק את מבנה המימון ואת ההשפעה שלו לאורך זמן, ולקבל החלטה כלכלית ברורה ומבוססת. בעבודה שלי אני מחבר בין תכנון כלכלי, חשיבה שיווקית וכלים טכנולוגיים, כדי להפוך רעיונות לפעילות שאפשר לנהל, למדוד ולשפר.",
  "אני גם נמנה עם יוזמי ומייסדי לובי 99 בשנת 2015, כחבר המועצה המייסדת של הארגון. הלובי הציבורי פועל לקידום האינטרסים הכלכליים של הציבור מול הכנסת והממשלה, מתוך מחויבות לשקיפות, לתחרות ולהוגנות כלכלית.",
];

/** EASY MORTE's own story, kept from the previous about text (first person, no added claims). */
export const ABOUT_BRAND = "הקמתי את EASY MORTE מתוך מטרה פשוטה, לקחת תהליך משכנתא מסורבל ולהפוך אותו לתהליך דיגיטלי, ברור, מהיר ומקצועי.";
