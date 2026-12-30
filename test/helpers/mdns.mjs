// WebKit hides the address of the computer in a connection behind a name in the local network. A computer for tests
// cannot look it up, so the brokers of the tests put the address back.
import os from "node:os";

const HOST = Object.values(os.networkInterfaces()).flat().find(a => a.family === "IPv4" && !a.internal)?.address || "127.0.0.1";

export const withAddress = text => text.replace(/[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}\.local/g, HOST);
