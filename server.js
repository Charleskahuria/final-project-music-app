// server.js
const express = require("express");
const cors = require("cors");

const app = express();
const PORT = 3000;

app.use(cors());

app.get("/api/deezer", async (req, res) => {
  try {
    const query = (req.query.q || "lofi chill").trim();

    const url = "https://api.deezer.com/search?q=" + encodeURIComponent(query);

    console.log("Fetching from:", url);

    const response = await fetch(url);

    if (!response.ok) {
      return res.status(response.status).json({
        error: "Deezer API error",
        status: response.status,
      });
    }

    const data = await response.json();

    return res.json(data);
  } catch (err) {
    console.error("Proxy error:", err);

    return res.status(500).json({
      error: "Failed to fetch from Deezer",
      message: err.message,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Proxy server running at http://localhost:${PORT}`);
});
