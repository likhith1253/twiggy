import { Masthead } from "../components/bits";

/** Public, because Google links to it from its login screen. Keep it true when the data model changes. */
export function Privacy() {
  return (
    <div className="page">
      <Masthead title="Privacy">
        <p>Twiggy Genie is a contest demo by Likhith Ponnada. Updated 26 December 2026.</p>
      </Masthead>
      <h2>What we keep</h2>
      <p>
        Your name, email, address, city, diet, allergies and budget, your cart and orders, your latest chat with Genie, the
        assistants you connect, and a log of actions such as searches and orders. Passwords and login tokens are stored
        only as hashes. Payments are pretend, so we never ask for a card.
      </p>
      <h2>If you continue with Google</h2>
      <p>
        We get your name, your email address and Google's id for your account, and use them only to log you in. We can't see your
        password, your mail or anything else in your account.
      </p>
      <h2>Who else sees it</h2>
      <ul style={{ listStyle: "disc", paddingLeft: 20 }}>
        <li>
          Google Gemini or Groq writes Genie's answers. They receive your chat messages, diet, allergies, city, budget, cart
          and usual dishes. We don't send them your name, email or address, unless you type them in the chat.
        </li>
        <li>An assistant you connect can see your cart and the orders it asks about, including the delivery address.</li>
        <li>If you join a group order, we keep the name, diet and allergies you give. Everyone in it sees your name, and the host sees what you picked.</li>
        <li>Render runs the site and Neon stores the database.</li>
        <li>
          While the microphone is on, what you say goes to Groq, which turns it into text, and Google Gemini reads Genie's replies
          aloud. We don't keep the recordings. If that voice is busy, your browser's own voice reads instead.
        </li>
      </ul>
      <p>We don't sell your data, show ads or use tracking cookies. The only cookies are the ones that log you in.</p>
      <h2>How long, and how to delete it</h2>
      <p>
        Search records are cleared after 90 days. Everything else stays until you press <b>Delete my account</b> on your profile
        page, which removes it at once. Exiting the demo does the same for a demo account.
      </p>
      <h2>Questions</h2>
      <p>Write to the contact address that Google shows when you log in with it.</p>
    </div>
  );
}
