/** Turns pieces of a server-sent event stream into the `data` of each complete event. */
export function sseParser() {
  let buffer = "";
  return (chunk: string): string[] => {
    buffer += chunk;
    // A "\r" at the very end may be half of "\r\n", so it waits for the next piece.
    const held = buffer.endsWith("\r") ? "\r" : "";
    const events = buffer.slice(0, buffer.length - held.length).replace(/\r\n?/g, "\n").split("\n\n");
    buffer = events.pop()! + held;
    return events
      .map((event) =>
        event
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n"),
      )
      .filter(Boolean);
  };
}
