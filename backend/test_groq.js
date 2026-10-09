const Groq = require("groq-sdk");
const groq = new Groq({ apiKey: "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" });

async function main() {
  const models = await groq.models.list();
  console.log(models.data.map(m => m.id));
}
main();
