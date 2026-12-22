/** One app process: it always leads (holds the connection) and has no other tabs to tell. */
export const alwaysLeader = {
  onRole(fn: (r: { role: "leader" }) => void) {
    fn({ role: "leader" });
    return () => {};
  },
};

export const noTabs = { postMessage() {}, onmessage: null, close() {} };
