import type { Metadata } from "next";
import { COMPANY } from "@/lib/company";
import { SESSION_COOKIE, SESSION_DAYS } from "@/lib/session";
import { Email, Ext, In, LegalTitle, Section, Summary, Table } from "../_ui";

export const metadata: Metadata = {
  title: "Cookies & Local Storage · Mapsie",
  description: "The cookies and browser storage Mapsie uses: essential ones, and optional analytics and advertising cookies only if you agree.",
};

export default function CookiesPage() {
  return (
    <>
      <LegalTitle
        title="Cookies & Local Storage"
        intro="The short version: we store what the site needs to work, and only use analytics or advertising cookies if you say yes."
      />

      <Summary>
        <ul>
          <li>We use one sign-in cookie (plus a few short-lived ones while you sign in), and only if you sign in.</li>
          <li>Your browser&apos;s local storage autosaves the map you&apos;re designing, so you don&apos;t lose your work.</li>
          <li>
            Analytics (Google Analytics) and advertising (Meta, Pinterest, Google Ads) cookies are optional and off unless you choose to allow
            them. Change your mind any time with &ldquo;Cookie settings&rdquo; at the bottom of every page.
          </li>
          <li>We count visits anonymously without storing anything on your device (see below).</li>
        </ul>
      </Summary>

      <Section id="what" n={1} title="What cookies and local storage are">
        <p>
          A <strong>cookie</strong> is a small text file a website saves in your browser, which your browser sends back to that
          site on each visit. <strong>Local storage</strong> is similar, but it stays in your browser and isn&apos;t sent to
          our servers automatically. The law treats both in the same way: a site needs your consent to use them, unless
          they&apos;re strictly necessary to provide something you&apos;ve asked for.
        </p>
      </Section>

      <Section id="what-we-use" n={2} title="What we use">
        <p>Everything below is strictly necessary for the site to do what you ask, so it doesn&apos;t need consent.</p>
        <Table
          head={["Name", "Type", "What it's for", "How long it lasts"]}
          rows={[
            [
              <code key="n">{SESSION_COOKIE}</code>,
              "Cookie",
              "Keeps you signed in to your account, so you can save designs and see your orders. Only set if you sign in.",
              `${SESSION_DAYS} days, or until you sign out`,
            ],
            [
              <code key="n">g_state</code>,
              "Cookie",
              "Set for a few minutes while you sign in with Google, to keep the sign-in secure and return you to the page you were on.",
              "10 minutes",
            ],
            [<code key="n">g_verifier</code>, "Cookie", "As above.", "10 minutes"],
            [<code key="n">g_next</code>, "Cookie", "As above.", "10 minutes"],
            [
              <code key="n">mapsie_consent</code>,
              "Cookie",
              "Remembers your cookie choices, so we don't ask on every page and only load what you agreed to.",
              "6 months",
            ],
            [
              <code key="n">mapsie-email-nudge</code>,
              "Local storage",
              "Remembers that you've seen (or dismissed) the offer to email yourself your design, so it doesn't keep appearing.",
              "Until you clear your browser's site data",
            ],
            [
              <code key="n">mapsie-design</code>,
              "Local storage",
              "Autosaves the design you're working on (including any photos you've added) and your chosen country, so your work is still there if you close the tab.",
              "Until you clear your browser's site data",
            ],
            [
              <code key="n">mapsie_draft</code>,
              "Cookie",
              "A random number that links your browser to a saved copy of the map you're working on, kept on our server, so your map is still there when you come back, even if your browser clears its storage. No sign-up needed.",
              "90 days from your last change",
            ],
            [
              <code key="n">mapsie_etsy_try</code>,
              "Cookie",
              "If you design your map before buying it on Etsy: the code of the map you saved, so it's offered to you again when you come back. No sign-up needed.",
              "180 days",
            ],
            [
              <code key="n">mapsie-etsy-try</code>,
              "Session storage",
              "Remembers you're designing before buying on Etsy, so prices and checkout stay hidden. Cleared when you close the tab.",
              "Until you close the tab",
            ],
            [
              <code key="n">mapsie-previous</code>,
              "Local storage",
              "Keeps the map you were working on when a link starts a new one (an example trip or a shared map), so you can switch back.",
              "Until you clear your browser's site data",
            ],
            [
              <code key="n">mapsie-offer</code>,
              "Local storage",
              "Your personal discount code from \u201cSave your map\u201d, so it's applied at checkout until it expires.",
              "Until it expires (60 minutes)",
            ],
            [
              <code key="n">mapsie-poll</code>,
              "Local storage",
              "Remembers that you've seen our one-question survey, so we don't ask again.",
              "Until you clear your browser's site data",
            ],
            [
              <code key="n">mapsie-style</code>,
              "Session storage",
              "If you came from an ad for one map style, keeps that style when you start from an example or describe your trip.",
              "Until you close the tab",
            ],
          ]}
        />
        <p>
          If you sign in to the admin area, the same sign-in cookie also records when you last entered your authenticator
          code.
        </p>
      </Section>

      <Section id="not-used" n={3} title="Optional cookies (only if you agree)">
        <p>
          These are only set if you choose &ldquo;Accept all&rdquo;, or switch them on under &ldquo;Choose&rdquo;. Nothing
          optional loads before you decide, and if your browser sends a Global Privacy Control signal we don&apos;t load them or
          ask. You can change your choices at any time with &ldquo;Cookie settings&rdquo; at the bottom of every page.
        </p>
        <Table
          head={["Name", "Who sets it", "What it's for", "How long it lasts"]}
          rows={[
            [<code key="n">_ga</code>, "Google Analytics (analytics)", "Tells visits apart, so we can see which pages help and where people get stuck.", "2 years"],
            [<code key="n">_ga_*</code>, "Google Analytics (analytics)", "Keeps track of the current visit.", "2 years"],
            [<code key="n">_gcl_au</code>, "Google Ads (advertising)", "Links an order to the Google ad that led to it, so we know which ads work.", "90 days"],
            [<code key="n">_fbp</code>, "Meta (advertising)", "Links visits and orders to Meta (Facebook and Instagram) ads, to measure them and show our ads to people likely to be interested.", "90 days"],
            [<code key="n">_fbc</code>, "Meta (advertising)", "Set when you arrive from a Meta ad, to link the visit to that ad.", "90 days"],
            [<code key="n">_pin_unauth</code>, "Pinterest (advertising)", "Links visits and orders to Pinterest ads, to measure them.", "1 year"],
            [<code key="n">_epik</code>, "Pinterest (advertising)", "Set when you arrive from a Pinterest ad, to link the visit to that ad.", "1 year"],
            [<code key="n">mapsie-conv-*</code>, "Mapsie (local storage, with either choice)", "Notes that an order has been counted, so it isn't reported twice.", "Until you clear your browser's site data"],
          ]}
        />
        <p>
          Google and Meta use these under their own privacy policies: see{" "}
          <Ext href="https://policies.google.com/technologies/partner-sites">how Google uses information from sites that use its services</Ext>{" "}
          , <Ext href="https://www.facebook.com/privacy/policy">Meta&apos;s privacy policy</Ext> and{" "}
          <Ext href="https://policy.pinterest.com/en-gb/privacy-policy">Pinterest&apos;s privacy policy</Ext>.
        </p>
        <p>
          To see which parts of the site work and where people get stuck, we count anonymous steps such as &quot;opened the
          designer&quot; and &quot;reached checkout&quot;. This uses a random number that exists only while the page is open: it
          isn&apos;t stored in a cookie or anywhere else on your device, it isn&apos;t linked to your name, email or IP address,
          and it&apos;s gone when you close or reload the page. If your browser sends a Global Privacy Control or Do Not Track
          signal, we don&apos;t count your visit at all. See our <In href="/legal/privacy">Privacy Policy</In>.
        </p>
        <p>
          If we ever add anything else that isn&apos;t strictly necessary, we&apos;ll update this page and our Privacy Policy
          first, and ask for your consent before setting it.
        </p>
      </Section>

      <Section id="third-parties" n={4} title="Other services you'll interact with">
        <ul>
          <li>
            <strong>Paying:</strong> checkout takes place on a secure page run by Stripe, which uses its own cookies to process
            payments and prevent fraud. See{" "}
            <Ext href="https://stripe.com/cookies-policy/legal">Stripe&apos;s cookie policy</Ext>.
          </li>
          <li>
            <strong>Signing in:</strong> when you sign in with Google you&apos;re briefly taken to Google&apos;s own sign-in page,
            where Google&apos;s cookies apply. See <Ext href="https://policies.google.com/technologies/cookies">Google&apos;s
            cookie policy</Ext>.
          </li>
          <li>
            <strong>Maps and search:</strong> to show the map and search for places, your browser loads map tiles from
            OpenFreeMap and elevation data from Amazon Web Services, and sends your searches to Photon (run by komoot). These
            requests share your IP address with those services, as any web request does, but we don&apos;t ask them to set
            cookies. See our <In href="/legal/privacy#sharing">Privacy Policy</In> for more.
          </li>
        </ul>
      </Section>

      <Section id="control" n={5} title="Managing and deleting them">
        <p>
          You can delete cookies and local storage for {COMPANY.site} at any time in your browser settings (usually under
          &ldquo;Privacy&rdquo; or &ldquo;Site data&rdquo;). If you do, you&apos;ll be signed out and any design you haven&apos;t
          saved to your account or ordered will be lost from that browser. Blocking these entirely will stop sign-in and
          autosave from working.
        </p>
        <p>
          Questions? Email <Email to={COMPANY.privacyEmail} />.
        </p>
      </Section>
    </>
  );
}
