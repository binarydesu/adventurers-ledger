// A list starts with the rules of the character. The browser tests of all editions take that filter out like this.

/** A click on the chip of the rules filter. `scope` is the list or a part of the page around it. */
export const allRules = scope => scope.getByRole("button", {name: /^Rules: 20\d\d/}).click();
