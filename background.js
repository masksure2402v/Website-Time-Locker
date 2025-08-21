// Background script to track time and manage locking
class WebsiteTimeTracker {
  constructor() {
    this.activeTabId = null;
    this.currentDomain = null;
    this.lastActiveTime = null;
    this.updateInterval = null;
    this.isCurrentlyActive = true; // Default to active for non-special sites
    
    this.init();
  }
  
  init() {
    // Listen for tab changes
    chrome.tabs.onActivated.addListener((activeInfo) => {
      this.handleTabChange(activeInfo.tabId);
    });
    
    // Listen for tab updates (URL changes and page loads)
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      // Check for URL changes on active tab
      if (changeInfo.url && tabId === this.activeTabId) {
        this.handleTabChange(tabId);
      }
      
      // Immediately check any tab when it starts loading
      if (changeInfo.status === 'loading' && tab.url && !tab.url.startsWith('chrome://')) {
        this.checkTabForImediateBlocking(tabId, tab.url);
      }
    });
    
    // Listen for window focus changes
    chrome.windows.onFocusChanged.addListener((windowId) => {
      if (windowId === chrome.windows.WINDOW_ID_NONE) {
        this.stopTracking();
      } else {
        chrome.tabs.query({active: true, windowId: windowId}, (tabs) => {
          if (tabs[0]) {
            this.handleTabChange(tabs[0].id);
          }
        });
      }
    });
    
    // Start tracking current tab
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
      if (tabs[0]) {
        this.handleTabChange(tabs[0].id);
      }
    });
  }
  
  handleTabChange(tabId) {
    this.stopTracking();
    
    chrome.tabs.get(tabId, (tab) => {
      if (tab && tab.url && !tab.url.startsWith('chrome://')) {
        const domain = this.extractDomain(tab.url);
        this.startTracking(tabId, domain);
        
        // Add small delay to ensure content script is loaded
        setTimeout(() => {
          this.checkAndBlockIfNeeded(domain);
        }, 500);
      }
    });
  }
  
  startTracking(tabId, domain) {
    this.activeTabId = tabId;
    this.currentDomain = domain;
    this.lastActiveTime = Date.now();
    this.isCurrentlyActive = true; // Start assuming active
    
    // Update time every second, but only track active time
    this.updateInterval = setInterval(() => {
      this.checkActivityAndUpdateTime();
      // Also periodically check if blocking status should change
      this.checkAndBlockIfNeeded(domain);
    }, 1000);
    
    // Check if this domain should be blocked
    this.checkAndBlockIfNeeded(domain);
  }
  
  stopTracking() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
    
    // Final time update before stopping
    if (this.currentDomain && this.lastActiveTime && this.isCurrentlyActive) {
      this.updateTimeSpent();
    }
    
    this.activeTabId = null;
    this.currentDomain = null;
    this.lastActiveTime = null;
    this.isCurrentlyActive = true;
  }
  
  async checkActivityAndUpdateTime() {
    if (!this.currentDomain || !this.lastActiveTime) return;
    
    let isActive = true;
    
    // For YouTube, check if user is actively watching
    if (this.currentDomain.includes('youtube.com')) {
      try {
        const response = await chrome.tabs.sendMessage(this.activeTabId, {
          action: 'getYouTubeActivity'
        });
        
        if (response) {
          isActive = response.isWatching;
        }
      } catch (error) {
        // If we can't communicate with content script, assume inactive for YouTube
        // This prevents counting time when content script isn't loaded or working
        isActive = false;
      }
    }
    
    // Update time only if currently active
    if (isActive && this.isCurrentlyActive) {
      this.updateTimeSpent();
    } else if (!isActive && this.isCurrentlyActive) {
      // User just became inactive, do final update
      this.updateTimeSpent();
    }
    
    // Update activity status and reset timer
    this.isCurrentlyActive = isActive;
    this.lastActiveTime = Date.now();
  }
  
  async updateTimeSpent() {
    if (!this.currentDomain || !this.lastActiveTime) return;
    
    const sessionTime = Date.now() - this.lastActiveTime;
    const today = new Date().toDateString();
    
    // Only count meaningful time (at least 500ms to avoid tiny increments)
    if (sessionTime < 500) return;
    
    // Get existing data
    const result = await chrome.storage.local.get([`time_${this.currentDomain}_${today}`]);
    const existingTime = result[`time_${this.currentDomain}_${today}`] || 0;
    
    // Update time
    await chrome.storage.local.set({
      [`time_${this.currentDomain}_${today}`]: existingTime + sessionTime
    });
    
    // Reset the timer
    this.lastActiveTime = Date.now();
  }
  
  async checkAndBlockIfNeeded(domain) {
    // Get rules
    const result = await chrome.storage.local.get(['rules']);
    const rules = result.rules || [];
    
    for (const rule of rules) {
      if (rule.targetSite === domain && rule.enabled) {
        const timeSpent = await this.getTimeSpent(rule.trackingSite);
        
        if (timeSpent < rule.requiredTime) {
          // Not enough time spent - close the tab
          try {
            chrome.tabs.remove(this.activeTabId);
          } catch (error) {
            console.error('Failed to close blocked tab:', error);
          }
          return true; // Site should be blocked
        } else {
          // Enough time spent - check if unlock period is still valid
          const shouldBlock = await this.checkUnlockPeriod(rule.trackingSite, rule.targetSite, rule.requiredTime);
          
          if (shouldBlock) {
            // 4-hour unlock period has expired - close the tab
            try {
              chrome.tabs.remove(this.activeTabId);
            } catch (error) {
              console.error('Failed to close expired tab:', error);
            }
            return true;
          } else {
            // Still within 4-hour unlock period - allow access
            // No action needed, tab remains open
          }
        }
      }
    }
    return false; // Site should not be blocked
  }

  async checkUnlockPeriod(trackingSite, targetSite, requiredTime) {
    const today = new Date().toDateString();
    const unlockKey = `unlock_${trackingSite}_${targetSite}_${today}`;
    
    // Get the unlock timestamp and time spent when unlocked
    const result = await chrome.storage.local.get([unlockKey, `unlock_time_${trackingSite}_${targetSite}_${today}`]);
    const unlockTimestamp = result[unlockKey];
    const timeWhenUnlocked = result[`unlock_time_${trackingSite}_${targetSite}_${today}`];
    
    const currentTime = await this.getTimeSpent(trackingSite);
    
    // If no unlock record exists, this is first time meeting requirement
    if (!unlockTimestamp) {
      // Set unlock timestamp and record current time spent
      await chrome.storage.local.set({
        [unlockKey]: Date.now(),
        [`unlock_time_${trackingSite}_${targetSite}_${today}`]: currentTime
      });
      return false; // Don't block - start 4-hour period
    }
    
    const fourHoursMs = 4 * 60 * 60 * 1000; // 4 hours in milliseconds
    const timeSinceUnlock = Date.now() - unlockTimestamp;
    
    // If 4 hours have passed since unlock
    if (timeSinceUnlock >= fourHoursMs) {
      // Check if user has earned a new unlock period by spending more time
      const additionalTimeNeeded = timeWhenUnlocked + requiredTime;
      
      if (currentTime >= additionalTimeNeeded) {
        // User has earned another unlock period
        await chrome.storage.local.set({
          [unlockKey]: Date.now(),
          [`unlock_time_${trackingSite}_${targetSite}_${today}`]: currentTime
        });
        return false; // Don't block - start new 4-hour period
      }
      
      return true; // Block - 4 hours expired and no new unlock earned
    }
    
    return false; // Still within 4-hour period
  }
  
  async getTimeSpent(domain) {
    const today = new Date().toDateString();
    const result = await chrome.storage.local.get([`time_${domain}_${today}`]);
    return result[`time_${domain}_${today}`] || 0;
  }
  
  extractDomain(url) {
    try {
      const hostname = new URL(url).hostname;
      return hostname.replace('www.', '');
    } catch {
      return url;
    }
  }
  
  async checkTabForImediateBlocking(tabId, url) {
    const domain = this.extractDomain(url);
    
    // Get rules
    const result = await chrome.storage.local.get(['rules']);
    const rules = result.rules || [];
    
    for (const rule of rules) {
      // Only block TARGET sites, never block TRACKING sites
      if (rule.targetSite === domain && rule.enabled) {
        const timeSpent = await this.getTimeSpent(rule.trackingSite);
        
        if (timeSpent < rule.requiredTime) {
          // Not enough time spent - close the tab immediately
          try {
            chrome.tabs.remove(tabId);
          } catch (error) {
            console.error('Failed to close blocked tab immediately:', error);
          }
          return true; // Tab was blocked
        } else {
          // Enough time spent - check if unlock period is still valid
          const shouldBlock = await this.checkUnlockPeriod(rule.trackingSite, rule.targetSite, rule.requiredTime);
          
          if (shouldBlock) {
            // 4-hour unlock period has expired - close the tab immediately
            try {
              chrome.tabs.remove(tabId);
            } catch (error) {
              console.error('Failed to close expired tab immediately:', error);
            }
            return true; // Tab was blocked
          }
        }
      }
    }
    return false; // Tab was not blocked
  }

  formatTime(ms) {
    const minutes = Math.floor(ms / (1000 * 60));
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    
    if (hours > 0) {
      return `${hours}h ${remainingMinutes}m`;
    }
    return `${minutes}m`;
  }
}

// Initialize the tracker
new WebsiteTimeTracker();