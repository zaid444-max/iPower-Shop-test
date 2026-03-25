const search = document.querySelector('.search');
const limit = document.querySelector('.item-qnt-fetch');

function getQueries() {
  return `search=${search.value.trim()}&limit=${limit.value}`
}

async function fetchItems() {
  const res = await fetch(`${serverIP}/itemsFilter?${getQueries()}`);
  const items = await res.json();
  return items;
}

function handleImg(img) {
  if (img === '' || !img) {
    img = "../imgs/no Photo.png"; // Empty png
  }
  return img;
}

const cardsRoot = document.getElementById("cards");

async function updateStockQnt(e, id, thisInp) {
  const exclKeys = ['-', 'e', 'E', '.', '+'];
  if (exclKeys.includes(e.key)) return e.preventDefault();

  if (e.key === 'Enter') {
    if (thisInp.value.trim() === '') {
      return Toastify({
        text: `Invalid number.`,
        duration: 2000,
        gravity: 'top', // or 'top'
        position: 'center', // or 'right', 'center'
        style: {
          background: 'rgb(154, 59, 59)',
          borderRadius: '10px',
        },
        stopOnFocus: true,
      }).showToast();
    }
    const res = await fetch(`${serverIP}/updateStockJardQnt`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        stock_num: thisInp.value.trim()
      })
    });
    const data = await res.json();
    if (!data.success) alert('Not successful')
    else{
      thisInp.classList.add('change-background');
      thisInp.blur();
      setTimeout(() => thisInp.classList.remove('change-background'), 1000);
    };
  }
}

function createCard(i) {
  const card = document.createElement("article");
  card.className = "card";
  card.dataset.id = i.id;
  const isJard = i.jard !== null;

  card.innerHTML = `
    <div class="card-media">
      <img src="${handleImg(i.img)}" alt="${escapeHtml(i.model_name)}">
    </div>
    <div class="card-body">
      <div class="title">
        <span class="model-name">${i.brand_name} ${i.model_name} ${i.color_name}</span>
        <span class="qnt-badge" aria-live="polite">${i.quantity}</span>
      </div>
      <div class="meta">${i.quality_name} ${i.category_name}</div>
      <div class="save-cont">
      <input type="number" class="curr-qnt-inp card-inp" placeholder="Jard"
      value="${!isJard ? '' : i.jard}" onkeydown="resetJard(event, ${i.id}, 'SaveBtn')"
      >
      <button class="save-btn" onclick="handleJard(${i.id}, this)">
      ${isJard ? 'Saved' : 'Save'}
      </button>
      <input type="number" class="stock-inp card-inp" placeholder="stock"
        onkeydown="updateStockQnt(event, ${i.id}, this)"
        value="${i.jard_stock || ''}"
      >
      <button class="refreash-btn" onclick="resetJard(event, ${i.id}, 'refrBtn')">Refreash</button>
      </div>
    </div>
  `;

  const modelName = card.querySelector('.model-name');
  if (modelName.textContent.length > 25) {
    modelName.style.fontSize = '10px';
  }

  if (isJard) {
    const saveBtn = card.querySelector('.save-btn');
    saveBtn.style.background = 'rgba(37, 143, 72, 1)';
  }
  
  if (i.boxId) {
    const boxIdDiv = document.createElement('div');
    boxIdDiv.className = 'box-id';

    const box = { id: i.boxId.split(' ')[0], color: i.boxId.split(' ')[1] };
    boxIdDiv.innerHTML = box.id;

    boxIdDiv.style.color = box.color;
    card.appendChild(boxIdDiv)
  }
  return card;
}

async function handleJard(id, btn) {
  if (btn.textContent.trim() === 'Saved') return;

  const currQntInp = btn.closest('.card').querySelector('.curr-qnt-inp');
  const jardNum = currQntInp.value.trim();
  if (jardNum === '') {
    Toastify({
      text: `Invalid number.`,
      duration: 2000,
      gravity: 'top', // or 'top'
      position: 'center', // or 'right', 'center'
      style: {
        background: 'rgb(154, 59, 59)',
        borderRadius: '10px',
      },
      stopOnFocus: true,
    }).showToast();
    return;
  }

  btn.innerHTML = `<div class="loader"></div>`;
  const computerName = localStorage.getItem('computerVal') || '';
  const res = await fetch(`${serverIP}/do-jard?${worQuer()}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jardNum, id, computerName, newDate: getCurrentTimestamp(),
      workerId: localStorage.getItem('workerName') || 1
    })
  });
  const data = await res.json();
  if (!data.success) return alert('Not successful');
  btn.closest('.card').querySelector('.qnt-badge').innerHTML = data.updatedQnt;
  btn.style.background = 'rgba(37, 143, 72, 1)';
  btn.innerHTML = 'Saved';
  currQntInp.focus();
}

async function resetJard(e, id, btnType) {
  const exclKeys = ['-', 'e', 'E', '.', '+'];
  if (exclKeys.includes(e.key)) return e.preventDefault();

  const currInp = e.target.closest('.card').querySelector('.curr-qnt-inp');
  const saveBtn = currInp.closest('.card').querySelector('.save-btn');
  if (saveBtn.textContent.trim() === 'Saved' && e.key !== 'F2') e.preventDefault();

  if (saveBtn.textContent.trim() === 'Saved') {
    if (btnType === 'SaveBtn' && e.key === 'F2') {
      e.preventDefault();
      triggerReset(id, currInp, saveBtn);
    } else if (btnType === 'refrBtn') {
      triggerReset(id, currInp, saveBtn);
    }
  }

  if (e.key === 'Enter') saveBtn.click();
}

async function triggerReset(id, currInp, saveBtn) {
  const res = await fetch(`${serverIP}/reset-jard?id=${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' }
  })
  const data = await res.json();
  if (!data.success) return alert('Not successful');

  currInp.value = '';
  currInp.closest('.card').querySelector('.stock-inp').value = '';
  saveBtn.style.background = '';
  saveBtn.innerHTML = 'Save';
  currInp.focus();
}

async function renderCards(list) {
  if (!list) list = await fetchItems();
  cardsRoot.innerHTML = "";
  if (!list || list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "No items to show";
    cardsRoot.appendChild(empty);
    return;
  }

  list = list.filter(i => {
    return i.disable !== 'checked';
  })

  const fragment = document.createDocumentFragment();
  list.forEach(i => fragment.appendChild(createCard(i)));
  cardsRoot.appendChild(fragment);
}

// simple HTML escape
function escapeHtml(str){
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

renderCards();

// Handling the search floating
document.addEventListener('DOMContentLoaded', () => {
  const fabContainer = document.querySelector('.fab-container');
  const fabButton = document.getElementById('searchFab');
  const searchBox = document.getElementById('searchBox');

  let isDragging = false;
  let startX, startY, initialX, initialY;

  // --- A. POSITION LOADING ---
  function loadPosition() {
    const savedLeft = localStorage.getItem('fabPositionLeft');
    const savedTop = localStorage.getItem('fabPositionTop');
    
    if (savedLeft && savedTop) {
      // Apply fixed position and saved coordinates
      fabContainer.style.position = 'fixed';
      fabContainer.style.left = savedLeft;
      fabContainer.style.top = savedTop;
      
      // Clear conflicting CSS values
      fabContainer.style.right = 'unset'; 
      fabContainer.style.bottom = 'unset'; 
    }
  }

  // --- B. DRAG START ---
  function dragStart(e) {
    e.preventDefault(); 
    
    // Determine if it's a touch or mouse event
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    
    isDragging = true;
    
    // Offset to calculate where the click happened within the button
    startX = clientX - fabContainer.offsetLeft;
    startY = clientY - fabContainer.offsetTop;
    
    // Store container's starting position for click detection
    initialX = fabContainer.offsetLeft;
    initialY = fabContainer.offsetTop;

    // Attach listeners for moving and stopping
    document.addEventListener('mousemove', dragging);
    document.addEventListener('mouseup', dragEnd);
    document.addEventListener('touchmove', dragging);
    document.addEventListener('touchend', dragEnd);
  }

  // --- C. DRAGGING (Boundary Checking Added) ---
  function dragging(e) {
    if (!isDragging) return;
    
    // Determine if it's a touch or mouse event
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    
    // 1. Calculate potential new position
    let newX = clientX - startX;
    let newY = clientY - startY;

    // 2. GET SCREEN BOUNDARIES
    const maxX = window.innerWidth - fabContainer.offsetWidth;
    const maxY = window.innerHeight - fabContainer.offsetHeight;

    // 3. APPLY BOUNDARY CHECKING (Clamping)
    // Ensure newX is not less than 0 (left edge) and not greater than maxX (right edge)
    newX = Math.min(Math.max(0, newX), maxX);
    
    // Ensure newY is not less than 0 (top edge) and not greater than maxY (bottom edge)
    newY = Math.min(Math.max(0, newY), maxY);

    // 4. Apply new position
    fabContainer.style.position = 'fixed'; 
    fabContainer.style.left = newX + 'px';
    fabContainer.style.top = newY + 'px';
    fabContainer.style.right = 'unset'; 
    fabContainer.style.bottom = 'unset'; 
  }

  // --- D. DRAG END / CLICK TOGGLE / POSITION SAVE ---
  function dragEnd(e) {
    isDragging = false;
    
    // Clean up listeners
    document.removeEventListener('mousemove', dragging);
    document.removeEventListener('mouseup', dragEnd);
    document.removeEventListener('touchmove', dragging);
    document.removeEventListener('touchend', dragEnd);

    // Check if the element hardly moved (i.e., it was a click, not a drag)
    const movedX = Math.abs(fabContainer.offsetLeft - initialX);
    const movedY = Math.abs(fabContainer.offsetTop - initialY);
    const isClick = movedX < 5 && movedY < 5; 

    if (isClick) {
      // 1. CLICK: Toggle the search box visibility
      searchBox.classList.toggle('visible');
      if (searchBox.classList.contains('visible')) {
        setTimeout(() => {
          searchBox.querySelector('input').focus();
        }, 100);
      }
    } else {
      // 2. DRAG: SAVE THE NEW POSITION to localStorage
      const newLeft = fabContainer.style.left;
      const newTop = fabContainer.style.top;
      
      localStorage.setItem('fabPositionLeft', newLeft);
      localStorage.setItem('fabPositionTop', newTop);
    }
  }

  // --- E. INITIALIZATION ---
  loadPosition(); 
  fabButton.addEventListener('mousedown', dragStart);
  fabButton.addEventListener('touchstart', dragStart);
});

let isF1Active;
search.oninput = () => {
  if (isF1Active) return;
  renderCards();
}

search.onkeydown = async (e) => {
  const searVal = search.value.trim();
  const fabButton = search.closest('.fab-container').querySelector('.fab-button');
  
  const brand = searVal?.split('*')[0]?.trim();
  const quality = searVal?.split('*')[1]?.trim();
  const category = searVal?.split('*')[2]?.trim();

  if (e.key === 'F1') {
    e.preventDefault();
    search.value = 'Brand*Quality*Category';
    isF1Active = true;

    fabButton.style.background = 'rgba(163, 9, 9, 1)';
  }
  if (e.key === 'F2' && isF1Active) {
    const allTogether = `
      ${brand !== 'Brand' ? brand : ''} ${quality !== 'Quality' ? quality : ''} ${category !== 'Category' ? category : ''}
    `
    const result = await Swal.fire({
      title: "Are you sure?",
      text: allTogether,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, delete it!",
      cancelButtonText: "Cancel",
      customClass: { popup: 'custom-popup' },
    });
    if (!result.isConfirmed) return;

    const res = await fetch(`${serverIP}/res-selected-jards`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand, quality, category })
    });
    const data = await res.json();
    if(!data.success) return Toastify({
      text: `Something went wrong!.`,
      duration: 2000,
      gravity: 'top', // or 'top'
      position: 'center', // or 'right', 'center'
      style: {
        background: 'rgb(154, 59, 59)',
        borderRadius: '10px',
      },
      stopOnFocus: true,
    }).showToast();

    isF1Active = false;
    fabButton.style.background = '';
    search.value = '';
    renderCards();
  }

  if (search.value.trim() === 'reset all' && e.key === 'F12') {
    e.preventDefault();
    const result = await Swal.fire({
      title: "Are you sure?",
      text: 'Reset all jard',
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, delete it!",
      cancelButtonText: "Cancel",
      customClass: { popup: 'custom-popup' },
    });
    if (!result.isConfirmed) return;

    await fetch(`${serverIP}/res-selected-jards`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand, quality, category, resetAll: true })
    });
    search.value = '';
    renderCards();
  }
}

limit.onkeydown = async (e) => {
  if (e.key === 'Enter') renderCards();
}

function getCurrentTimestamp() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0'); // Months are 0-based
  const day = String(now.getDate()).padStart(2, '0');

  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}