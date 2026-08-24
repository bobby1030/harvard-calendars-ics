import assert from "node:assert/strict";
import test from "node:test";
import { buildCalendar, pageCount, parseCalendarHtml } from "../src/index.js";

test("extracts an event card and converts EDT to UTC", () => {
  const html = `
    <article class="event-card event-card--horizontal">
      <a href="/event/econ-3008"><h3 class="event-card__heading">ECON 3008: Workshop &amp; Seminar</h3></a>
      <div class="event-card__date">September 2, 2026</div>
      <div class="event-card__time"><div class="event-card--delimiter">|</div>12:00PM - 1:15PM EDT</div>
      <div class="event-card__address"><div class="event-card--delimiter">|</div>Littauer M-16</div>
      <div class="event-card__description"><p>Andrew Kao, “Diplomatic Cables”</p></div>
    </article>
    <article class="event-card">
      <a href="/event/econ-history"><h3 class="event-card__heading">Economic History</h3></a>
      <div class="event-card__date">November 2, 2026</div>
      <div class="event-card__time">4:30PM - 5:45PM EST</div>
    </article>`;
  const events = parseCalendarHtml(html, "https://www.economics.harvard.edu/calendar");

  assert.equal(events.length, 2);
  assert.equal(events[0].title, "ECON 3008: Workshop & Seminar");
  assert.equal(events[0].url, "https://www.economics.harvard.edu/event/econ-3008");
  assert.equal(events[0].start.toISOString(), "2026-09-02T16:00:00.000Z");
  assert.equal(events[0].location, "Littauer M-16");
  assert.equal(events[0].description, "Andrew Kao, “Diplomatic Cables”");
  assert.equal(events[1].start.toISOString(), "2026-11-02T21:30:00.000Z");

  const calendar = buildCalendar(events, new Date("2026-08-23T00:00:00Z"));
  assert.match(calendar, /LOCATION:Littauer M-16\r\n/);
  assert.match(calendar, /DESCRIPTION:Andrew Kao\\, “Diplomatic Cables”\r\n/);
});

test("finds every Drupal pager page", () => {
  assert.equal(pageCount('<a href="?page=1">2</a><a href="?search=&amp;page=3">Last</a>'), 4);
});
