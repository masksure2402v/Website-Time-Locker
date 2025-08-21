// ------------------------
// YouTube Activity Tracker
// ------------------------
class YouTubeActivityTracker {
  constructor() {
    this.isPlaying = false;
    this.currentVideo = null;
    this.lastVideoTime = 0;
    this.videoProgressCheckTime = Date.now();
    this.observer = null;
    this.videoCheckInterval = null;
    this.progressThreshold = 2000;

    this.init();
  }

  init() {
    this.waitForYouTube();
    this.setupFocusTracking();
  }

  waitForYouTube() {
    const checkYouTubeReady = () => {
      const videoPlayer = document.querySelector('video');
      if (videoPlayer) {
        this.setupVideoTracking();
        this.setupMutationObserver();
      } else {
        setTimeout(checkYouTubeReady, 1000);
      }
    };
    checkYouTubeReady();
  }

  setupVideoTracking() {
    this.videoCheckInterval = setInterval(() => {
      this.checkVideoStatus();
      this.checkVideoProgress();
    }, 1000);

    document.addEventListener('play', () => {
      this.isPlaying = true;
      this.updateVideoProgress();
    }, true);

    document.addEventListener('pause', () => {
      this.isPlaying = false;
    }, true);

    document.addEventListener('ended', () => {
      this.isPlaying = false;
    }, true);

    document.addEventListener('seeking', () => {
      this.updateVideoProgress();
    }, true);
  }

  setupMutationObserver() {
    this.observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.target.matches && mutation.target.matches('h1.title, #title h1, .title.ytd-video-primary-info-renderer')) {
          this.updateCurrentVideo();
          this.updateVideoProgress();
        }

        if (mutation.addedNodes) {
          mutation.addedNodes.forEach((node) => {
            if (node.tagName === 'VIDEO' || (node.querySelector && node.querySelector('video'))) {
              this.setupVideoEvents();
            }
          });
        }
      });
    });

    this.observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: false
    });
  }

  setupVideoEvents() {
    const videos = document.querySelectorAll('video');
    videos.forEach(video => {
      if (!video.hasAttribute('data-tracked')) {
        video.setAttribute('data-tracked', 'true');

        video.addEventListener('play', () => {
          this.isPlaying = true;
          this.updateVideoProgress();
        });

        video.addEventListener('pause', () => {
          this.isPlaying = false;
        });

        video.addEventListener('seeking', () => {
          this.updateVideoProgress();
        });

        video.addEventListener('timeupdate', () => {
          this.updateVideoProgress();
        });
      }
    });
  }

  setupFocusTracking() {
    let isWindowFocused = true;

    window.addEventListener('focus', () => {
      isWindowFocused = true;
    });

    window.addEventListener('blur', () => {
      isWindowFocused = false;
    });

    this.isWindowFocused = () => isWindowFocused;
  }

  checkVideoStatus() {
    const video = document.querySelector('video');
    if (video) {
      this.isPlaying = !video.paused && !video.ended && video.readyState > 2;
      this.updateCurrentVideo();
    }
  }

  checkVideoProgress() {
    const video = document.querySelector('video');
    if (video && this.isPlaying) {
      const currentTime = video.currentTime;
      const now = Date.now();

      if (Math.abs(currentTime - this.lastVideoTime) > 0.5) {
        this.lastVideoTime = currentTime;
        this.videoProgressCheckTime = now;
      }
    }
  }

  updateVideoProgress() {
    const video = document.querySelector('video');
    if (video) {
      this.lastVideoTime = video.currentTime;
      this.videoProgressCheckTime = Date.now();
    }
  }

  updateCurrentVideo() {
    const titleSelectors = [
      'h1.title.ytd-video-primary-info-renderer',
      '#title h1',
      '.title.ytd-video-primary-info-renderer',
      'h1[class*="title"]'
    ];

    let videoTitle = 'Unknown Video';
    for (const selector of titleSelectors) {
      const titleElement = document.querySelector(selector);
      if (titleElement && titleElement.textContent.trim()) {
        videoTitle = titleElement.textContent.trim();
        break;
      }
    }

    this.currentVideo = {
      title: videoTitle,
      url: window.location.href,
      timestamp: Date.now()
    };
  }

  isActivelyWatching() {
    const now = Date.now();
    const timeSinceProgress = now - this.videoProgressCheckTime;

    return (
      this.isPlaying &&
      this.isWindowFocused() &&
      timeSinceProgress < this.progressThreshold
    );
  }

  getCurrentVideoTitle() {
    return this.currentVideo ? this.currentVideo.title : null;
  }

  getActivityData() {
    const video = document.querySelector('video');
    return {
      isPlaying: this.isPlaying,
      isActivelyWatching: this.isActivelyWatching(),
      currentVideo: this.currentVideo,
      videoCurrentTime: video ? video.currentTime : 0,
      lastVideoTime: this.lastVideoTime,
      timeSinceProgress: Date.now() - this.videoProgressCheckTime
    };
  }

  destroy() {
    if (this.observer) {
      this.observer.disconnect();
    }
    if (this.videoCheckInterval) {
      clearInterval(this.videoCheckInterval);
    }
  }
}

// ------------------------
// Activity Reporter (No Blocking)
// ------------------------
class ActivityReporter {
  constructor() {
    this.youtubeTracker = null;
    this.initialize();
  }

  initialize() {
    if (this.isYouTubeDomain()) {
      this.initializeYouTubeTracking();
    }

    // Listen for messages from background script
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === 'getYouTubeActivity') {
        sendResponse({
          isWatching: this.youtubeTracker ? this.youtubeTracker.isActivelyWatching() : false,
          videoTitle: this.youtubeTracker ? this.youtubeTracker.getCurrentVideoTitle() : null
        });
      }
    });
  }

  isYouTubeDomain() {
    return window.location.hostname.includes('youtube.com');
  }

  initializeYouTubeTracking() {
    this.youtubeTracker = new YouTubeActivityTracker();
  }
}

// Start the activity reporter (no blocking functionality)
const activityReporter = new ActivityReporter();