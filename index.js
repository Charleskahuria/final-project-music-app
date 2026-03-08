// script.js
// VibeTunes - Vanilla JS Player Logic

(function () {
  "use strict";

  // ========================================================
  // STATE
  // ========================================================
  const state = {
    playlist: [],
    currentIndex: 0,
    isPlaying: false,
    defaultQuery: "lofi chill",
  };

  // ========================================================
  // DOM REFERENCES
  // ========================================================
  let audioEl;
  let coverEl;
  let titleEl;
  let artistEl;
  let playBtnEl;
  let nextBtnEl;
  let prevBtnEl;
  let progressContainerEl;
  let progressEl;
  let searchInputEl;
  let topTracksEl;

  // ========================================================
  // API
  // ========================================================
  const DEEZER_BASE_URL = "http://localhost:3000/api/deezer?q=";
  function buildDeezerUrl(query) {
    var safeQuery = (query || "").trim();
    if (!safeQuery) {
      safeQuery = state.defaultQuery || "lofi chill";
    }
    return DEEZER_BASE_URL + encodeURIComponent(safeQuery);
  }

  function mapDeezerTracks(raw) {
    if (!raw || !Array.isArray(raw.data)) return [];

    return raw.data
      .filter(function (item) {
        return (
          item &&
          item.preview &&
          typeof item.preview === "string" &&
          item.preview.trim() !== "" &&
          item.artist &&
          item.artist.name &&
          item.album
        );
      })
      .map(function (item) {
        return {
          title: item.title || "Unknown Title",
          artist: (item.artist && item.artist.name) || "Unknown Artist",
          preview: item.preview,
          cover:
            (item.album &&
              (item.album.cover_big ||
                item.album.cover_medium ||
                item.album.cover)) ||
            "",
        };
      });
  }

  function showApiError(message, options) {
    options = options || {};
    console.error("[VibeTunes] API Error:", message);

    var primary = options.primaryText || "Something went wrong";
    var secondary =
      options.secondaryText ||
      "We couldn’t load tracks right now. Please try again.";

    if (titleEl) {
      titleEl.textContent = primary;
    }
    if (artistEl) {
      artistEl.textContent = secondary;
    }

    // Visually reset progress bar on failure
    if (progressEl) {
      progressEl.style.width = "0%";
    }
  }

  async function fetchTracks(query) {
    var url = buildDeezerUrl(query);

    try {
      var response = await fetch(url, { method: "GET" });

      // CORS / opaque response
      if (response.type === "opaque") {
        showApiError("CORS / opaque response from Deezer.", {
          primaryText: "Deezer request blocked",
          secondaryText:
            "The Deezer API blocked this request in the browser (CORS). Try using a backend proxy.",
        });
        return [];
      }

      if (!response.ok) {
        showApiError("HTTP " + response.status + " " + response.statusText, {
          primaryText: "Unable to reach Deezer",
          secondaryText:
            "We got a " +
            response.status +
            " error from Deezer. Please try again later.",
        });
        return [];
      }

      var contentType = response.headers.get("content-type") || "";
      if (contentType.indexOf("application/json") === -1) {
        showApiError("Unexpected content type: " + contentType, {
          primaryText: "Unexpected Deezer response",
          secondaryText:
            "We didn’t get JSON back from Deezer. A proxy or CORS tool may be required.",
        });
        return [];
      }

      var data;
      try {
        data = await response.json();
      } catch (parseError) {
        showApiError("JSON parse error: " + parseError.message, {
          primaryText: "Couldn’t read Deezer data",
          secondaryText:
            "We received a response but couldn’t parse it. Please refresh or try again.",
        });
        return [];
      }

      var tracks = mapDeezerTracks(data);

      if (!tracks.length) {
        showApiError(
          "Empty results for query: " + (query || state.defaultQuery),
          {
            primaryText: "No tracks found",
            secondaryText:
              "We couldn’t find playable previews for that search. Try a different keyword.",
          },
        );
        return [];
      }

      // At least some tracks have a preview URL; still possible that a specific
      // preview 404s or fails to play, but that is handled in the player layer.
      return tracks;
    } catch (error) {
      var isNetworkError = error instanceof TypeError;
      if (
        isNetworkError &&
        typeof navigator !== "undefined" &&
        navigator &&
        navigator.onLine === false
      ) {
        showApiError("Offline: " + (error.message || "Network error"), {
          primaryText: "You’re offline",
          secondaryText:
            "Check your internet connection, then try searching again.",
        });
      } else if (isNetworkError) {
        showApiError("Network error: " + (error.message || "Unknown error"), {
          primaryText: "Network issue",
          secondaryText:
            "We couldn’t reach Deezer. Check your connection or use a backend proxy.",
        });
      } else {
        showApiError(error.message || "Unknown error", {
          primaryText: "Unexpected error",
          secondaryText:
            "Something unexpected happened while talking to Deezer. Please try again.",
        });
      }

      return [];
    }
  }
  // ========================================================
  // PLAYER ENGINE
  // ========================================================

  function getCurrentTrack() {
    if (!state.playlist.length) return null;
    return state.playlist[state.currentIndex] || null;
  }

  function loadTrack(index) {
    if (!state.playlist.length || index < 0 || index >= state.playlist.length) {
      return;
    }

    state.currentIndex = index;
    const track = getCurrentTrack();
    if (!track || !audioEl) return;

    audioEl.src = track.preview;
    audioEl.load();

    if (titleEl) titleEl.textContent = track.title;
    if (artistEl) artistEl.textContent = track.artist;
    if (coverEl && track.cover) coverEl.src = track.cover;

    // Auto play on load
    play().catch(function () {
      // Autoplay might be blocked by the browser; leave player in "paused" state
      pause();
    });
  }

  function play() {
    const track = getCurrentTrack();
    if (!audioEl || !track) return Promise.resolve();

    const playPromise = audioEl.play();
    if (!playPromise || typeof playPromise.then !== "function") {
      // Older browsers: assume sync
      state.isPlaying = true;
      updatePlayButton(true);
      return Promise.resolve();
    }

    return playPromise
      .then(function () {
        state.isPlaying = true;
        updatePlayButton(true);
      })
      .catch(function (error) {
        console.warn("[VibeTunes] play() failed:", error);
        state.isPlaying = false;
        updatePlayButton(false);
      });
  }

  function pause() {
    if (!audioEl) return;
    audioEl.pause();
    state.isPlaying = false;
    updatePlayButton(false);
  }

  function togglePlayPause() {
    if (!audioEl || !state.playlist.length) return;

    if (state.isPlaying) {
      pause();
    } else {
      // If no source yet but we have a playlist, ensure a track is loaded
      if (!audioEl.src) {
        loadTrack(state.currentIndex);
      } else {
        play();
      }
    }
  }

  function nextTrack() {
    if (!state.playlist.length) return;
    const nextIndex = (state.currentIndex + 1) % state.playlist.length;
    loadTrack(nextIndex);
  }

  function prevTrack() {
    if (!state.playlist.length) return;
    const len = state.playlist.length;
    const prevIndex = (state.currentIndex - 1 + len) % len;
    loadTrack(prevIndex);
  }

  function handleEnded() {
    nextTrack();
  }

  function handleTimeUpdate() {
    if (!audioEl || !progressEl) return;

    const duration = audioEl.duration;
    const current = audioEl.currentTime;

    if (!duration || isNaN(duration) || duration <= 0) {
      return;
    }

    const percent = (current / duration) * 100;
    progressEl.style.width = Math.min(Math.max(percent, 0), 100) + "%";
  }

  function handleProgressClick(event) {
    if (!audioEl || !progressContainerEl || !audioEl.duration) return;

    const rect = progressContainerEl.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const ratio = Math.min(Math.max(clickX / rect.width, 0), 1);

    audioEl.currentTime = ratio * audioEl.duration;
  }

  // ========================================================
  // UI CONTROLLER
  // ========================================================

  function updatePlayButton(isPlaying) {
    if (!playBtnEl) return;

    playBtnEl.classList.toggle("is-playing", !!isPlaying);

    const currentLabel = playBtnEl.getAttribute("aria-label") || "Play";
    const newLabel = isPlaying ? "Pause" : "Play";
    if (currentLabel !== newLabel) {
      playBtnEl.setAttribute("aria-label", newLabel);
    }
  }

  function renderTopTracks(list) {
    if (!topTracksEl) return;

    topTracksEl.innerHTML = "";

    list.slice(0, 10).forEach(function (track, index) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "trackItem";
      btn.id = "topTrackItem" + index;
      btn.setAttribute("aria-label", track.title + " by " + track.artist);
      btn.dataset.index = String(index);

      const img = document.createElement("img");
      img.src = track.cover || "";
      img.alt = "";
      img.loading = "lazy";

      btn.appendChild(img);
      topTracksEl.appendChild(btn);
    });
  }

  function handleTopTrackClick(event) {
    const target = event.target;
    if (!target) return;

    // Find the closest trackItem
    const trackItem = target.closest(".trackItem");
    if (!trackItem || !topTracksEl.contains(trackItem)) return;

    const indexStr = trackItem.dataset.index;
    if (!indexStr) return;

    const index = parseInt(indexStr, 10);
    if (isNaN(index)) return;

    if (!state.playlist.length) return;

    loadTrack(index);
  }

  function handleSearchKeyDown(event) {
    if (event.key !== "Enter") return;
    if (!searchInputEl) return;

    const query = searchInputEl.value.trim();
    if (!query) return;

    event.preventDefault();
    searchAndReplacePlaylist(query);
  }

  async function searchAndReplacePlaylist(query) {
    const tracks = await fetchTracks(query);
    if (!tracks.length) {
      return;
    }

    state.playlist = tracks;
    state.currentIndex = 0;

    renderTopTracks(state.playlist);
    loadTrack(state.currentIndex);
  }

  // ========================================================
  // EVENT BINDING
  // ========================================================

  function bindEvents() {
    if (playBtnEl) {
      playBtnEl.addEventListener("click", togglePlayPause);
    }
    if (nextBtnEl) {
      nextBtnEl.addEventListener("click", nextTrack);
    }
    if (prevBtnEl) {
      prevBtnEl.addEventListener("click", prevTrack);
    }
    if (audioEl) {
      audioEl.addEventListener("timeupdate", handleTimeUpdate);
      audioEl.addEventListener("ended", handleEnded);
    }
    if (progressContainerEl) {
      progressContainerEl.addEventListener("click", handleProgressClick);
    }
    if (searchInputEl) {
      searchInputEl.addEventListener("keydown", handleSearchKeyDown);
    }
    if (topTracksEl) {
      topTracksEl.addEventListener("click", handleTopTrackClick);
    }
  }

  // ========================================================
  // INITIALIZER
  // ========================================================

  async function init() {
    audioEl = document.getElementById("audio");
    coverEl = document.getElementById("cover");
    titleEl = document.getElementById("title");
    artistEl = document.getElementById("artist");
    playBtnEl = document.getElementById("playBtn");
    nextBtnEl = document.getElementById("nextBtn");
    prevBtnEl = document.getElementById("prevBtn");
    progressContainerEl = document.getElementById("progressContainer");
    progressEl = document.getElementById("progress");
    searchInputEl = document.getElementById("searchInput");
    topTracksEl = document.getElementById("topTracks");

    if (!audioEl) {
      console.error(
        '[VibeTunes] Missing required <audio id="audio"> element in HTML.',
      );
      return;
    }

    bindEvents();

    // Initial load with default query
    await searchAndReplacePlaylist(state.defaultQuery);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
