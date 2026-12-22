import { useEffect, useState } from "react";

export default function App() {
  const [status, setStatus] = useState("connecting");

  useEffect(() => {
    fetch("/health")
      .then((r) => setStatus(r.ok ? "online" : "offline"))
      .catch(() => setStatus("offline"));
  }, []);

  return (
    <main>
      <h1>Twiggy Genie</h1>
      <p role="status">Kitchen is {status}</p>
    </main>
  );
}
