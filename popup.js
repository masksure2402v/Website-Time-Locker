// Popup script for managing rules and viewing stats
class PopupManager {
  constructor() {
    this.init();
  }
  
  async init() {
    // Check if password setup is needed
    const needsPasswordSetup = await this.checkPasswordSetup();
    if (needsPasswordSetup) {
      await this.showInitialPasswordSetup();
      return; // Don't load other content until password is set
    }
    
    // Load and display rules
    await this.loadRules();
    
    // Load and display time stats
    await this.loadTimeStats();
    
    // Setup event listeners
    document.getElementById('addRule').addEventListener('click', () => this.addRule());
    document.getElementById('changePassword').addEventListener('click', () => this.changePassword());
    
    // Allow Enter key to add rule
    document.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        const target = e.target;
        if (target.id === 'trackingSite' || target.id === 'requiredMinutes' || target.id === 'targetSite') {
          this.addRule();
        }
      }
    });
  }
  
  async checkPasswordSetup() {
    const result = await chrome.storage.local.get(['passwordSet']);
    return !result.passwordSet;
  }
  
  async showInitialPasswordSetup() {
    // Hide main content
    document.body.innerHTML = `
      <div class="initial-setup">
        <div class="setup-container">
          <div class="setup-header">
            <h1>🔒 Website Time Locker</h1>
            <h2>Welcome! Set Your Password</h2>
            <p>To protect your productivity rules, please set a secure password:</p>
          </div>
          
          <div class="setup-form">
            <input type="password" id="setupPassword" placeholder="Enter your password" minlength="4">
            <input type="password" id="setupConfirmPassword" placeholder="Confirm your password" minlength="4">
            <button id="setupPasswordBtn">Set Password & Continue</button>
            <div id="setupError" class="setup-error"></div>
          </div>
          
          <div class="setup-info">
            <h3>Why do we need a password?</h3>
            <ul>
              <li>🛡️ Prevents disabling important blocking rules</li>
              <li>🎯 Maintains focus during work sessions</li>
              <li>💪 Builds better self-control habits</li>
              <li>🔐 Keeps your productivity settings secure</li>
            </ul>
          </div>
        </div>
      </div>
      
      <style>
        .initial-setup {
          padding: 20px;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          color: white;
          min-height: 500px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        
        .setup-container {
          background: rgba(255, 255, 255, 0.1);
          border-radius: 20px;
          padding: 30px;
          backdrop-filter: blur(10px);
          box-shadow: 0 20px 40px rgba(0, 0, 0, 0.3);
          max-width: 400px;
          text-align: center;
        }
        
        .setup-header h1 {
          margin: 0 0 10px 0;
          font-size: 24px;
        }
        
        .setup-header h2 {
          margin: 0 0 15px 0;
          font-size: 20px;
          color: #f0f0f0;
        }
        
        .setup-header p {
          margin: 0 0 25px 0;
          opacity: 0.9;
          line-height: 1.4;
        }
        
        .setup-form {
          margin-bottom: 25px;
        }
        
        .setup-form input {
          width: 100%;
          padding: 12px;
          margin-bottom: 10px;
          border: 2px solid rgba(255, 255, 255, 0.3);
          border-radius: 8px;
          background: rgba(255, 255, 255, 0.1);
          color: white;
          font-size: 16px;
          box-sizing: border-box;
        }
        
        .setup-form input::placeholder {
          color: rgba(255, 255, 255, 0.7);
        }
        
        .setup-form input:focus {
          outline: none;
          border-color: rgba(255, 255, 255, 0.6);
          background: rgba(255, 255, 255, 0.15);
        }
        
        .setup-form button {
          width: 100%;
          padding: 12px;
          background: rgba(255, 255, 255, 0.2);
          border: 2px solid rgba(255, 255, 255, 0.3);
          border-radius: 8px;
          color: white;
          font-size: 16px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.3s ease;
        }
        
        .setup-form button:hover {
          background: rgba(255, 255, 255, 0.3);
          border-color: rgba(255, 255, 255, 0.5);
          transform: translateY(-2px);
        }
        
        .setup-error {
          margin-top: 10px;
          padding: 8px;
          background: rgba(255, 76, 87, 0.2);
          border: 1px solid rgba(255, 76, 87, 0.5);
          border-radius: 4px;
          font-size: 14px;
          min-height: 20px;
        }
        
        .setup-info {
          text-align: left;
          background: rgba(255, 255, 255, 0.05);
          padding: 15px;
          border-radius: 8px;
        }
        
        .setup-info h3 {
          margin: 0 0 10px 0;
          font-size: 16px;
          text-align: center;
        }
        
        .setup-info ul {
          margin: 0;
          padding-left: 20px;
        }
        
        .setup-info li {
          margin-bottom: 5px;
          font-size: 14px;
          line-height: 1.3;
        }
      </style>
    `;
    
    // Add event listeners for setup
    const setupBtn = document.getElementById('setupPasswordBtn');
    const passwordInput = document.getElementById('setupPassword');
    const confirmInput = document.getElementById('setupConfirmPassword');
    const errorDiv = document.getElementById('setupError');
    
    const handleSetup = async () => {
      const password = passwordInput.value;
      const confirmPassword = confirmInput.value;
      
      // Clear previous errors
      errorDiv.textContent = '';
      
      // Validation
      if (!password) {
        errorDiv.textContent = 'Please enter a password';
        return;
      }
      
      if (password.length < 4) {
        errorDiv.textContent = 'Password must be at least 4 characters long';
        return;
      }
      
      if (password !== confirmPassword) {
        errorDiv.textContent = 'Passwords do not match';
        return;
      }
      
      try {
        // Hash and store password
        const hashedPassword = await this.hashPassword(password);
        await chrome.storage.local.set({ 
          extensionPassword: hashedPassword,
          passwordSet: true 
        });
        
        // Show success and reload
        errorDiv.style.background = 'rgba(76, 175, 80, 0.2)';
        errorDiv.style.borderColor = 'rgba(76, 175, 80, 0.5)';
        errorDiv.textContent = 'Password set successfully! Loading extension...';
        
        // Reload the popup after a short delay
        setTimeout(() => {
          location.reload();
        }, 1500);
        
      } catch (error) {
        errorDiv.textContent = 'Error setting password. Please try again.';
      }
    };
    
    setupBtn.addEventListener('click', handleSetup);
    
    // Allow Enter key to set password
    [passwordInput, confirmInput].forEach(input => {
      input.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          handleSetup();
        }
      });
    });
    
    // Focus first input
    passwordInput.focus();
  }
  
  async initializePassword() {
    // This method is no longer needed as we handle setup in showInitialPasswordSetup
    return;
  }
  
  async loadRules() {
    const result = await chrome.storage.local.get(['rules']);
    const rules = result.rules || [];
    
    const rulesList = document.getElementById('rulesList');
    
    if (rules.length === 0) {
      rulesList.innerHTML = '<div class="no-rules">No rules configured</div>';
      return;
    }
    
    rulesList.innerHTML = rules.map((rule, index) => `
      <div class="rule ${rule.protected ? 'protected' : ''}">
        <div class="rule-info">
          ${rule.protected ? '🔐 ' : ''}<strong>${rule.targetSite}</strong> locked until<br>
          ${rule.requiredMinutes}min on ${rule.trackingSite}
          ${rule.protected ? '<br><small>Protected rule</small>' : ''}
        </div>
        <div class="rule-controls">
          <div class="toggle ${rule.enabled ? 'active' : ''}" 
               data-index="${index}"></div>
          <button class="delete-btn" data-index="${index}">🗑️</button>
        </div>
      </div>
    `).join('');
    
    // Add event listeners for toggles and delete buttons
    document.querySelectorAll('.toggle').forEach(toggle => {
      toggle.addEventListener('click', async (e) => {
        const index = parseInt(e.target.getAttribute('data-index'));
        const rule = rules[index];
        
        if (rule && rule.protected) {
          const passwordValid = await this.promptForPassword('Toggle Rule');
          if (!passwordValid) return;
        }
        
        this.toggleRule(index);
      });
    });
    
    document.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const index = parseInt(e.target.getAttribute('data-index'));
        const rule = rules[index];
        
        if (rule && rule.protected) {
          const passwordValid = await this.promptForPassword('Delete Rule');
          if (!passwordValid) return;
        }
        
        this.deleteRule(index);
      });
    });
  }
  
  async deleteRule(index) {
    if (!confirm('Are you sure you want to delete this rule?')) {
      return;
    }
    
    const result = await chrome.storage.local.get(['rules']);
    const rules = result.rules || [];
    
    if (rules[index]) {
      rules.splice(index, 1);
      await chrome.storage.local.set({ rules });
      await this.loadRules();
    }
  }
  
  async toggleRule(index) {
    const result = await chrome.storage.local.get(['rules']);
    const rules = result.rules || [];
    
    if (rules[index]) {
      rules[index].enabled = !rules[index].enabled;
      await chrome.storage.local.set({ rules });
      await this.loadRules();
    }
  }
  
  async addRule() {
    const trackingSite = document.getElementById('trackingSite').value.trim();
    const requiredMinutes = parseInt(document.getElementById('requiredMinutes').value);
    const targetSite = document.getElementById('targetSite').value.trim();
    
    if (!trackingSite || !requiredMinutes || !targetSite) {
      alert('Please fill in all fields');
      return;
    }
    
    if (requiredMinutes < 1) {
      alert('Required minutes must be at least 1');
      return;
    }
    
    // Clean up domain names
    const cleanTrackingSite = this.cleanDomain(trackingSite);
    const cleanTargetSite = this.cleanDomain(targetSite);
    
    const newRule = {
      trackingSite: cleanTrackingSite,
      targetSite: cleanTargetSite,
      requiredMinutes: requiredMinutes,
      requiredTime: requiredMinutes * 60 * 1000, // Convert to milliseconds
      enabled: true,
      protected: true // New rules are protected by default
    };
    
    // Get existing rules
    const result = await chrome.storage.local.get(['rules']);
    const rules = result.rules || [];
    
    // Check for duplicates
    const duplicate = rules.find(rule => 
      rule.targetSite === cleanTargetSite && rule.trackingSite === cleanTrackingSite
    );
    
    if (duplicate) {
      alert('A rule for this combination already exists');
      return;
    }
    
    // Add new rule
    rules.push(newRule);
    await chrome.storage.local.set({ rules });
    
    // Clear form
    document.getElementById('trackingSite').value = '';
    document.getElementById('requiredMinutes').value = '';
    document.getElementById('targetSite').value = '';
    
    // Reload rules display
    await this.loadRules();
  }
  
  cleanDomain(domain) {
    // Remove protocol and www
    return domain.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  }
  
  async loadTimeStats() {
    const today = new Date().toDateString();
    const result = await chrome.storage.local.get();
    
    const timeStats = {};
    
    // Extract time data for today
    Object.keys(result).forEach(key => {
      if (key.startsWith('time_') && key.endsWith('_' + today)) {
        const domain = key.replace('time_', '').replace('_' + today, '');
        timeStats[domain] = result[key];
      }
    });
    
    const statsDiv = document.getElementById('timeStats');
    
    if (Object.keys(timeStats).length === 0) {
      statsDiv.innerHTML = 'No time tracked today';
      return;
    }
    
    // Sort by time spent (descending)
    const sortedStats = Object.entries(timeStats)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 10); // Show top 10
    
    statsDiv.innerHTML = sortedStats.map(([domain, time]) => `
      <div style="margin-bottom: 8px;">
        <strong>${domain}</strong>
        <span class="time-display">${this.formatTime(time)}</span>
      </div>
    `).join('');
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
  
  async hashPassword(password) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }
  
  async verifyPassword(inputPassword) {
    const result = await chrome.storage.local.get(['extensionPassword']);
    const storedHash = result.extensionPassword;
    
    if (!storedHash) return false;
    
    const inputHash = await this.hashPassword(inputPassword);
    return inputHash === storedHash;
  }
  
  async changePassword() {
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    
    // Always require current password (no exceptions)
    if (!currentPassword) {
      this.showPasswordStatus('Current password is required', 'error');
      return;
    }
    
    if (!newPassword) {
      this.showPasswordStatus('Please enter a new password', 'error');
      return;
    }
    
    if (newPassword !== confirmPassword) {
      this.showPasswordStatus('New passwords do not match', 'error');
      return;
    }
    
    if (newPassword.length < 4) {
      this.showPasswordStatus('Password must be at least 4 characters', 'error');
      return;
    }
    
    if (currentPassword === newPassword) {
      this.showPasswordStatus('New password must be different from current password', 'error');
      return;
    }
    
    // Verify current password
    const isCurrentPasswordValid = await this.verifyPassword(currentPassword);
    if (!isCurrentPasswordValid) {
      this.showPasswordStatus('Current password is incorrect', 'error');
      return;
    }
    
    // Set new password
    const hashedPassword = await this.hashPassword(newPassword);
    await chrome.storage.local.set({ 
      extensionPassword: hashedPassword,
      passwordSet: true 
    });
    
    // Clear form
    document.getElementById('currentPassword').value = '';
    document.getElementById('newPassword').value = '';
    document.getElementById('confirmPassword').value = '';
    
    this.showPasswordStatus('Password updated successfully!', 'success');
  }
  
  showPasswordStatus(message, type) {
    const statusDiv = document.getElementById('passwordStatus');
    statusDiv.textContent = message;
    statusDiv.className = `password-status ${type}`;
    
    // Clear message after 3 seconds
    setTimeout(() => {
      statusDiv.textContent = '';
      statusDiv.className = 'password-status';
    }, 3000);
  }
  
  async promptForPassword(action) {
    return new Promise((resolve) => {
      // Create modal
      const modal = document.createElement('div');
      modal.className = 'password-modal';
      modal.innerHTML = `
        <div class="password-modal-content">
          <h3>${action}</h3>
          <p>Enter password to ${action.toLowerCase()}:</p>
          <input type="password" id="modalPassword" placeholder="Password">
          <div class="password-modal-buttons">
            <button class="confirm-btn">Confirm</button>
            <button class="cancel-btn">Cancel</button>
          </div>
        </div>
      `;
      
      document.body.appendChild(modal);
      
      const passwordInput = modal.querySelector('#modalPassword');
      const confirmBtn = modal.querySelector('.confirm-btn');
      const cancelBtn = modal.querySelector('.cancel-btn');
      
      // Focus password input
      passwordInput.focus();
      
      // Handle confirm
      const handleConfirm = async () => {
        const password = passwordInput.value;
        const isValid = await this.verifyPassword(password);
        
        if (isValid) {
          document.body.removeChild(modal);
          resolve(true);
        } else {
          passwordInput.value = '';
          passwordInput.placeholder = 'Incorrect password, try again';
          passwordInput.style.borderColor = '#ff4757';
          passwordInput.focus();
        }
      };
      
      // Handle cancel
      const handleCancel = () => {
        document.body.removeChild(modal);
        resolve(false);
      };
      
      // Event listeners
      confirmBtn.addEventListener('click', handleConfirm);
      cancelBtn.addEventListener('click', handleCancel);
      passwordInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          handleConfirm();
        } else if (e.key === 'Escape') {
          handleCancel();
        }
      });
      
      // Click outside to cancel
      modal.addEventListener('click', (e) => {
        if (e.target === modal) {
          handleCancel();
        }
      });
    });
  }
}

// Initialize popup manager
const popupManager = new PopupManager();