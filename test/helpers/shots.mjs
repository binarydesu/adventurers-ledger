// Screenshots for a person who looks at a change. Without SHOTS=<folder>, a test takes none.
import path from "node:path";

export const DEVICES = {phone: {width: 390, height: 844}, tablet: {width: 820, height: 1180}, computer: {width: 1280, height: 800}};

export const shoot = (page, name) => (process.env.SHOTS ? page.screenshot({path: path.join(process.env.SHOTS, `${name}.png`)}) : null);
