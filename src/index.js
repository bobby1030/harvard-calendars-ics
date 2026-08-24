const SOURCE = "https://www.economics.harvard.edu/calendar?search=&sort_bef_combine=chronological&list_type=grid";
const PATH = "/harvard-econ.ics";
const DAY = 86400;
const CACHE_VERSION = "2";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== PATH) return new Response("Not found", { status: 404 });

    url.search = `?v=${CACHE_VERSION}`;
    const key = new Request(url);
    const cached = await caches.default.match(key);
    if (cached) return cached;

    try {
      const events = await fetchEvents(env);
      if (!events.length) throw new Error("No events found");

      const response = new Response(buildCalendar(events), {
        headers: {
          "Content-Type": "text/calendar; charset=utf-8",
          "Content-Disposition": 'inline; filename="harvard-econ.ics"',
          "Cache-Control": `public, max-age=${DAY}, s-maxage=${DAY}`,
          "X-Calendar-Version": CACHE_VERSION,
        },
      });
      ctx.waitUntil(caches.default.put(key, response.clone()));
      return response;
    } catch (error) {
      console.error(error);
      return new Response("Unable to retrieve the Harvard Economics calendar.", { status: 502 });
    }
  },
};

async function fetchEvents(env) {
  const first = await fetchPage(env, 0);
  const pages = pageCount(first);
  const html = [first];
  for (let page = 1; page < pages; page++) {
    await new Promise((resolve) => setTimeout(resolve, 10000));
    html.push(await fetchPage(env, page));
  }
  const events = html.flatMap((page) => parseCalendarHtml(page, SOURCE));
  return [...new Map(events.map((event) => [event.url, event])).values()];
}

async function fetchPage(env, page) {
  const url = new URL(SOURCE);
  url.searchParams.set("page", page);

  const response = await env.MYBROWSER.quickAction("content", {
    url: url.toString(),
    userAgent: USER_AGENT,
    setExtraHTTPHeaders: { "Accept-Language": "en-US,en;q=0.9" },
    gotoOptions: { waitUntil: "domcontentloaded", timeout: 45000 },
    waitForSelector: { selector: ".event-card", timeout: 20000 },
    rejectResourceTypes: ["image", "stylesheet", "font", "media"],
  });
  if (!response.ok) throw new Error(`Browser Run returned ${response.status}`);

  const data = await response.json();
  if (!data.success || typeof data.result !== "string") throw new Error("Browser Run returned no HTML");
  return data.result;
}

export function pageCount(html) {
  const pages = [...html.matchAll(/(?:\?|&|&amp;)page=(\d+)/g)].map((match) => Number(match[1]));
  return Math.max(0, ...pages) + 1;
}

export function parseCalendarHtml(html, baseUrl) {
  const events = [];
  for (const card of elementsWithClass(html, "event-card")) {
    const href = /<a\b[^>]*href=["']([^"']*\/event\/[^"']*)["']/i.exec(card)?.[1];
    const title = field(card, "event-card__heading");
    const range = parseDateTime(`${field(card, "event-card__date")} ${field(card, "event-card__time")}`);
    if (!href || !title || !range) continue;

    events.push({
      title,
      url: new URL(decode(href), baseUrl).toString(),
      start: range.start,
      end: range.end,
      location: field(card, "event-card__address").replace(/^\|\s*/, ""),
      description: field(card, "event-card__description"),
    });
  }
  return events;
}

function parseDateTime(text) {
  const date = /(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2}),\s+(\d{4})/i.exec(text);
  const time = /(\d{1,2}):(\d{2})\s*(AM|PM)\s*[-–—]\s*(\d{1,2}):(\d{2})\s*(AM|PM)\s*(EDT|EST)/i.exec(text);
  if (!date || !time) return null;

  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const month = months.indexOf(date[1].slice(0, 3).toLowerCase());
  const offset = time[7].toUpperCase() === "EST" ? 5 : 4;
  const makeDate = (hour, minute, meridiem) => {
    hour = Number(hour) % 12 + (meridiem.toUpperCase() === "PM" ? 12 : 0);
    return new Date(Date.UTC(Number(date[3]), month, Number(date[2]), hour + offset, Number(minute)));
  };
  return {
    start: makeDate(time[1], time[2], time[3]),
    end: makeDate(time[4], time[5], time[6]),
  };
}

export function buildCalendar(events, now = new Date()) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Bobby Ho//Harvard Economics Calendar//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Harvard Economics",
  ];
  const stamp = utc(now);

  for (const event of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${new URL(event.url).pathname.replace(/\W/g, "-")}@ics.bobbyho.me`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${utc(event.start)}`,
      `DTEND:${utc(event.end)}`,
      `SUMMARY:${escapeIcs(event.title)}`,
    );
    if (event.location) lines.push(`LOCATION:${escapeIcs(event.location)}`);
    if (event.description) lines.push(`DESCRIPTION:${escapeIcs(event.description)}`);
    lines.push(`URL:${event.url}`, "END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

function field(card, className) {
  return text(elementsWithClass(card, className)[0] || "");
}

function elementsWithClass(html, className) {
  const results = [];
  const opening = /<([a-z][\w:-]*)\b[^>]*>/gi;
  let match;

  while ((match = opening.exec(html))) {
    const classes = /\bclass=["']([^"']*)["']/i.exec(match[0])?.[1].split(/\s+/) || [];
    if (!classes.includes(className)) continue;

    const tag = new RegExp(`<(/?)${match[1]}\\b[^>]*>`, "gi");
    tag.lastIndex = opening.lastIndex;
    let depth = 1;
    let end;
    while ((end = tag.exec(html))) {
      depth += end[1] ? -1 : 1;
      if (!depth) {
        results.push(html.slice(opening.lastIndex, end.index));
        opening.lastIndex = tag.lastIndex;
        break;
      }
    }
  }
  return results;
}

function text(html) {
  return decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function decode(value) {
  const named = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">", nbsp: " " };
  return value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, code) => {
    if (code[0] !== "#") return named[code.toLowerCase()] ?? entity;
    const hex = code[1].toLowerCase() === "x";
    return String.fromCodePoint(Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10));
  });
}

function utc(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcs(value) {
  return value.replace(/\\/g, "\\\\").replace(/([;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
}

function fold(line) {
  return (line.match(/.{1,73}/gu) || [""]).join("\r\n ");
}
