document.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', function (event) {
    event.preventDefault(); // Prevent immediate navigation

    // Add the animation class to the body
    document.body.classList.add('animate-out');

    // Wait for the animation to complete, then navigate
    setTimeout(() => {
      window.location.href = link.href;
    }, 200); // Match this delay with the animation duration
  });
});

const isLocal =
  location.hostname === "localhost" ||
  location.hostname === "127.0.0.1" ||
  location.hostname === "[::1]" ||
  location.hostname.startsWith("192.168.") ||
  location.hostname.startsWith("10.") ||
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(location.hostname) ||
  location.hostname.endsWith(".local") ||
  location.protocol === "file:";

const public = isLocal ? '/public' : '';

const sidebar = document.querySelector('.most-upper-head-div');

document.addEventListener('mousemove', function (e) {
  if (e.clientX > 220) {
    sidebar ? sidebar.classList.remove('hidden') : '';
  }
})

const topbarButt = document.querySelector('.topbarButt');
if (topbarButt) {
  topbarButt.addEventListener('click', function () {
    sidebar.classList.add('hidden');
  })
}

const serverIP = isLocal ? `http://${window.location.hostname}:3000` : '';

const returnIcon = document.querySelector('.fa-arrow-left');
returnIcon?.addEventListener('click', function () {
  window.history.back();
});

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') {
    e.preventDefault();
    window.history.back()
  };
})

const compInp = document.querySelector('.comp-inp');
if (compInp) {
  compInp.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      localStorage.setItem('computerVal', compInp.value.trim());
      alert(`${compInp.value.trim()} saved`);
    }
  })

  compInp.value = localStorage.getItem('computerVal') || '';
}

window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    sessionStorage.setItem('bfcache-reload', 'true');
    window.location.reload();
  }
});

async function passApi(password) {
  const res = await fetch(`${serverIP}/check-password?password=${password}`);
  const data = await res.json();

  return data.isPass ? true : false;
}

async function checkPassword(href) {
  const userInp = prompt('Enter password: ');

  const isPassCorr = await passApi(userInp);

  isPassCorr ? window.location.href = href :
    alert('The password is incorrect');
}

setInterval(async () => {
  await fetch(`${serverIP}/select1`);
}, 30000);

const dbIcon = document.getElementById('database');
if (dbIcon) {
  dbIcon.onclick = async () => {
    Toastify({
      text: `دوای کەمێکی تر داتا بۆ تیلیگرامەکەت دەچێت`,
      duration: 3000,
      gravity: 'top', // or 'top'
      position: 'center', // or 'right', 'center'
      style: {
        background: 'rgba(40, 165, 113, 1)',
        borderRadius: '10px',
      },
      stopOnFocus: true,
    }).showToast();

    const res = await fetch(`${serverIP}/backup-db`);
    const data = await res.json();

    if (data.success) {
      Toastify({
        text: `گەیشت`,
        duration: 2000,
        gravity: 'top', // or 'top'
        position: 'center', // or 'right', 'center'
        style: {
          background: 'rgba(40, 165, 113, 1)',
          borderRadius: '10px',
        },
        stopOnFocus: true,
      }).showToast();
    }
  }
}