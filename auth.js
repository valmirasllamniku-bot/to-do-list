// Shkurtesë për të gjetur elementet e formularit në faqe.
const $ = selector => document.querySelector(selector);
let mode = 'login';

// Ndërron pamjen mes kyçjes dhe regjistrimit dhe përditëson fushat përkatëse.
function setMode(nextMode) {
  mode = nextMode;
  const signup = mode === 'signup';
  $('#login-tab').classList.toggle('active', !signup);
  $('#signup-tab').classList.toggle('active', signup);
  $('#name-field').hidden = !signup;
  $('#name').required = signup;
  $('#password').autocomplete = signup ? 'new-password' : 'current-password';
  $('#heading').textContent = signup ? 'Krijo llogarinë tënde' : 'Mirë se u ktheve';
  $('#intro').textContent = signup ? 'Nis të organizosh ditën, një detyrë në herë.' : 'Kyçu në llogarinë tënde për të vazhduar.';
  $('#submit-btn').textContent = signup ? 'Krijo llogari' : 'Kyçu në llogari';
  $('#error').textContent = '';
}

// Dërgon të dhënat e formularit te API-ja dhe kontrollon përgjigjen e serverit.
async function api(url, data) {
  const response = await fetch(url, {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Serveri i aplikacionit nuk po përgjigjet. Ndale Live Server-in, hape folderin e projektit dhe nise me npm start. Pastaj hape http://localhost:3000.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Kërkesa nuk u krye. Provo përsëri.');
  return result;
}

// Nëse përdoruesi është ende i kyçur, kalohet direkt te dashboard-i.
fetch('/api/me', { credentials: 'same-origin' }).then(response => {
  if (response.ok) window.location.replace('index.html');
}).catch(() => {});

$('#login-tab').addEventListener('click', () => setMode('login'));
$('#signup-tab').addEventListener('click', () => setMode('signup'));
// Dërgon formularin te regjistrimi ose kyçja dhe shfaq gabimet në faqe.
$('#auth-form').addEventListener('submit', async event => {
  event.preventDefault();
  $('#error').textContent = '';
  $('#submit-btn').disabled = true;
  $('#submit-btn').textContent = 'Duke u lidhur…';
  const data = { email: $('#email').value.trim(), password: $('#password').value };
  if (mode === 'signup') data.name = $('#name').value.trim();
  try {
    await api(mode === 'signup' ? '/api/register' : '/api/login', data);
    window.location.replace('index.html');
  } catch (error) {
    $('#error').textContent = error.message;
    $('#submit-btn').disabled = false;
    $('#submit-btn').textContent = mode === 'signup' ? 'Krijo llogari' : 'Kyçu në llogari';
  }
});
