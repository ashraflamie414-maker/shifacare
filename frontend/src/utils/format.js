export const money = (n) => `${Number(n).toLocaleString("en-US")} EGP`;
export const date = (d) => (d ? new Date(d).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "-");
