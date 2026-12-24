import app from './app.js';

const portValue = process.env.PORT ?? '3000';
if (!/^\d+$/.test(portValue)) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}
const PORT = Number(portValue);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65_535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

app.listen(PORT, () => {
  console.log(`Visualize AI backend running on http://localhost:${PORT}`);
});