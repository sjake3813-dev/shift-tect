'use strict';

window.shift.onHud(({ message, tone }) => {
  const pill = document.getElementById('pill');
  pill.className = `pill ${tone}`;
  pill.querySelector('.icon').textContent = tone === 'ok' ? '✓' : '!';
  pill.querySelector('.msg').textContent = message;
  // restart the entrance animation for back-to-back toasts
  pill.style.animation = 'none';
  void pill.offsetWidth;
  pill.style.animation = '';
});
