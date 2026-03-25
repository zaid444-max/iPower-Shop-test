const table = document.querySelector('table');
const tbody = table.querySelector('tbody');
const search = document.querySelector('.search');
const typeFilter = document.querySelector('.type-filter');

const addItem = document.querySelector('.add-item');
addItem.onclick = async function() {
  let typeChecked = 'All';
  const typeFilVal = typeFilter.value;
  if (typeFilVal === 'Same Price') typeChecked = 'same_pri';   
  if (typeFilVal === 'Same Buy Price') typeChecked = 'same_buy_Pri';   
  if (typeFilVal === 'Universal') typeChecked = 'universal';   
  if (typeFilVal === 'All') typeChecked = 'All';   
  const res = await fetch(`${serverIP}/add-related-item`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ 
      main_item: null,
      relatedProds: [],
      type: typeChecked,
      searVal: search.value.trim(),
      typeVal: typeFilter.value,
    })
  });
  const data = await res.json();
  dispRelProds(data.relProds);
}

async function fetchRelItems(searVal, typeVal) {
  const res = await fetch(`${serverIP}/get-rel-items?searVal=${searVal || ''}
  ` + `&typeVal=${typeVal || 'All'}`);
  const data = await res.json();
  return data.relProds;
}

typeFilter.onchange = async function() {
  const searVal = search.value.trim();
  const typeVal = typeFilter.value;
  dispRelProds(null, searVal, typeVal);
}

const clearTextIc = document.querySelector('.fa-times');
search.oninput = function() {
  const searVal = this.value.trim();
  const typeVal = typeFilter.value;
  dispRelProds(undefined, searVal, typeVal);
  clearTextIc.style.display = searVal !== '' ? 'block' : 'none';
}

clearTextIc.onclick = function() {
  search.value = '';
  const searVal = search.value.trim();
  const typeVal = typeFilter.value;
  dispRelProds(undefined, searVal, typeVal);
  this.style.display = 'none';
}

async function dispRelProds(relProds, searVal, typeVal) {
  if (!relProds) relProds = await fetchRelItems(searVal, typeVal);
  const html = relProds.map((prod, ind) => {
    let mainItem = prod.name;
    if (!mainItem) mainItem = 'Select an item ...';

    prod.relatedItems?.sort((a, b) => {
      const aDis_or = Number(a.dis_or);
      const bDis_or = Number(b.dis_or);
      return aDis_or - bDis_or;
    })

    const relatedProds = prod.relatedItems?.map((i, ind, arr) => {
      const spanCls = `class="rel-span"`;
      const spanClick = `onclick="delRelIt(${prod.id}, ${i.id}, '${i.fName}')"`;
      const spanFName = `data-fname="${i.fName}"`;
      const span = `
      <div class="rel-it-cont">
        <span ${spanCls} ${spanClick} ${spanFName}>${i.name}</span>
        <i class="fa fa-minus"></i>
      </div>
      `;
      return span;
    }).join(' - ');
    const removeItem = `onclick="removeItem(${prod.id})"`;
    const addMainIt = `onclick="addMainIt(${prod.id})"`;
    const addRelIts = `onclick="addRelIts(${prod.id})"`;
    const showRelIts = `onclick="showRelIts(${prod.id})"`;

    function optionCheck(val) {
      return prod[val] === 1 ? 'checked' : '';
    }
    
    return `
    <tr>
      <td>${ind + 1}</td>
      <td ${addMainIt}>${mainItem}</td>
      <td class="rel-prods-td">
        ${relatedProds || ''}
        <i class="fa fa-plus" ${addRelIts}></i>
        <i class="fa fa-eye" ${showRelIts}></i>
      </td>
      <td class="type-td">
      <div class="all-type-cont">
        <div class="type-container">
          <input
            type="checkbox" class="type-checkbox" ${optionCheck('same_pri')}
            onchange="changeSelect(${prod.id}, 'same_pri')" id="same_pri${prod.id}"
          >
          <label class="type-label" for="same_pri${prod.id}">Same Price</label>
        </div>
        <div class="type-container">
          <input
            type="checkbox" class="type-checkbox" ${optionCheck('same_buy_Pri')}
            onchange="changeSelect(${prod.id}, 'same_buy_Pri')" id="same_buy_Pri${prod.id}"
          >
          <label class="type-label" for="same_buy_Pri${prod.id}">Same Buy Price</label>
        </div>
        <div class="type-container">
          <input
            type="checkbox" class="type-checkbox" ${optionCheck('universal')}
            onchange="changeSelect(${prod.id}, 'universal')" id="universal${prod.id}"
          >
          <label class="type-label" for="universal${prod.id}">Universal</label>
        </div>
      </div>
      </td>
      <td>
        <i class="fa fa-trash removeProdBin" ${removeItem}></i>
      </td>
    </tr>`;
  }).join('');
  tbody.innerHTML = html;
}

async function changeSelect(id, type) {
  await fetch(`${serverIP}/update-rel-type?id=${id}&type=${type}`);
}

let tooltipTimeout;
document.addEventListener('mouseover', function(e) {
  const span = e.target.closest('.rel-span');
  if (span && span.getAttribute('data-fname')) {
    tooltipTimeout = setTimeout(() => {
      showTooltip(span, span.getAttribute('data-fname'));
    }, 0); // Show after 400ms
  }
});
document.addEventListener('mouseout', function(e) {
  const span = e.target.closest('.rel-span');
  if (span) {
    clearTimeout(tooltipTimeout);
    hideTooltip();
  }
});

function showTooltip(target, text) {
  let tooltip = document.getElementById('custom-tooltip');
  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.id = 'custom-tooltip';
    tooltip.className = 'custom-tooltip';
    document.body.appendChild(tooltip);
  }
  tooltip.textContent = text;
  const rect = target.getBoundingClientRect();
  tooltip.style.top = `${rect.bottom + 6}px`;
  tooltip.style.left = `${rect.left}px`;
  tooltip.style.display = 'block';
}
function hideTooltip() {
  const tooltip = document.getElementById('custom-tooltip');
  if (tooltip) tooltip.style.display = 'none';
}

dispRelProds();

async function removeItem(id) {
  const result = await Swal.fire({
    title: "Are you sure to delete it?",
    text: "You can't undo it later",
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Yes, delete it!",
    cancelButtonText: "Cancel",
    customClass: {
      popup: 'custom-popup',
    },
  });
  if (!result.isConfirmed) return;
  const searVal = search.value.trim();
  const typeVal = typeFilter.value;
  const res = await fetch(`${serverIP}/delete-rel-prod?id=${id}&searVal=${searVal}`
  + `&typeVal=${typeVal}`
  );
  const data = await res.json();
  const relProds = data.relProds;
  dispRelProds(relProds)
}

async function fetchFiltIts(searVal = '') {
  const res = await fetch(`${serverIP}/items-filter-byName?searVal=${searVal}`);
  const data = await res.json();
  return data.filtItems;
}

const searchInput = document.getElementById('mainItemSearch');
async function addMainIt(id) {
  const searVal = searchInput.value.trim();
  const res = await fetch(`${serverIP}/items-filter-byName?searVal=${searVal}`);
  const data = await res.json();
  let filtItems = data.filtItems;
  filtItems = filtItems.filter(i => (i.disable !== 'checked' || i.noExcel !== 'checked'))
  const modal = document.getElementById('mainItemModal');
  const list = document.getElementById('mainItemList');

  modal.style.display = 'flex';

  let currentIndex = 0;

  function renderList(items, highlightIndex = 0) {
    list.innerHTML = items.map((i, idx) =>
      `<li data-id="${i.id}" class="${idx === highlightIndex ? 'highlight' : ''}">${i.name}</li>`
    ).join('');
    const highlighted = list.querySelector('.highlight');
    if (highlighted) highlighted.scrollIntoView({ block: 'nearest' });
  }
  renderList(filtItems, currentIndex);

  document.getElementById('closeMainItemModal').onclick = closeMainItemModal;
  modal.onclick = function(e) {
    if (e.target === modal) closeMainItemModal();
  }

  list.onclick = function(e) {
    if (e.target.tagName === 'LI') {
      const itemId = searchInput.getAttribute('main-id');
      const mainId = e.target.getAttribute('data-id');
      selectMainItem(itemId, mainId);
    }
  };

  // Keyboard navigation
  searchInput.onkeydown = function(e) {
    if (['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) {
      e.preventDefault();
      if (e.key === 'ArrowDown') {
        currentIndex = (currentIndex + 1) % filtItems.length;
        renderList(filtItems, currentIndex);
      } else if (e.key === 'ArrowUp') {
        currentIndex = (currentIndex - 1 + filtItems.length) % filtItems.length;
        renderList(filtItems, currentIndex);
      } else if (e.key === 'Enter') {
        const itemId = searchInput.getAttribute('main-id');
        const mainId = filtItems[currentIndex]?.id;
        if (mainId) selectMainItem(itemId, mainId);
      }
    }
  };

  searchInput.focus();
  if (id) searchInput.setAttribute('main-id', id);
}

searchInput.oninput = function() {addMainIt()};

function closeMainItemModal() {
  document.getElementById('mainItemModal').style.display = 'none';
  searchInput.value = '';
}

async function selectMainItem(itemId, mainId) {
  const searVal = search.value.trim();
  const typeVal = typeFilter.value;
  const res = await fetch
  (`${serverIP}/update-rel-prod?itemId=${itemId}&mainId=${mainId}&searVal=${searVal}`
  + `&typeVal=${typeVal}`
  );
  const data = await res.json();
  // if (data.exists) return alert(`Already available`);
  if (data.both) return alert(`Can't exists in both main and related items`);
  const relProds = data.relProds;
  dispRelProds(relProds);
  closeMainItemModal();
}

async function addRelIts(id) {
  let filtItems = await fetchFiltIts();

  const oldDropdown = document.getElementById('relItemsDropdown');
  if (oldDropdown) oldDropdown.remove();

  // Find the plus icon that was clicked
  const plusIcons = document.querySelectorAll('.fa-plus');
  let plusIcon = null;
  plusIcons.forEach(icon => {
    if (icon.getAttribute('onclick') === `addRelIts(${id})`) plusIcon = icon;
  });
  if (!plusIcon) return;

  const rect = plusIcon.getBoundingClientRect();

  // Create dropdown container
  const dropdown = document.createElement('div');
  dropdown.id = 'relItemsDropdown';
  dropdown.className = 'rel-items-dropdown';
  dropdown.style.top = `${rect.bottom + 4}px`;
  dropdown.style.left = `${rect.left - 50}px`;
  dropdown.style.position = 'fixed';

  // Create search input
  const search = document.createElement('input');
  search.type = 'text';
  search.className = 'modal-search';
  search.placeholder = 'Search items...';

  // Create list
  const list = document.createElement('ul');
  list.className = 'rel-items-list';
  list.style.listStyle = 'none';
  list.style.padding = '0';
  list.style.margin = '0';

  // Keyboard navigation state
  let currentIndex = 0;

  // Render list function
  function renderList(items, highlightIndex = 0) {
    list.innerHTML = items.map((i, idx) =>
      `<li data-id="${i.id}" class="${idx === highlightIndex ? 'highlight' : ''}">${i.name}</li>`
    ).join('');
    const highlighted = list.querySelector('.highlight');
    if (highlighted) highlighted.scrollIntoView({ block: 'nearest' });
  }
  renderList(filtItems, currentIndex);

  // Filter on search
  search.oninput = async function() {
    const searVal = search.value.trim();
    filtItems = await fetchFiltIts(searVal);
    currentIndex = 0;
    renderList(filtItems, currentIndex);
  };

  // Keyboard navigation
  search.onkeydown = async function(e) {
    if (['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) {
      e.preventDefault();
      if (e.key === 'ArrowDown') {
        currentIndex = (currentIndex + 1) % filtItems.length;
        renderList(filtItems, currentIndex);
      } else if (e.key === 'ArrowUp') {
        currentIndex = (currentIndex - 1 + filtItems.length) % filtItems.length;
        renderList(filtItems, currentIndex);
      } else if (e.key === 'Enter') {
        const clickedItemId = id;
        const addedItemId = filtItems[currentIndex]?.id;
        if (addedItemId) {
          await selectRelatedItem(clickedItemId, addedItemId, dropdown);
        }
      }
    }
  };

  // Handle selection
  list.onclick = async function(e) {
    if (e.target.tagName === 'LI') {
      const clickedItemId = id;
      const addedItemId = e.target.getAttribute('data-id');
      await selectRelatedItem(clickedItemId, addedItemId, dropdown);
    }
  };

  // Remove dropdown if clicked outside
  document.addEventListener('mousedown', function handler(e) {
    if (!dropdown.contains(e.target) && e.target !== plusIcon) {
      dropdown.remove();
      document.removeEventListener('mousedown', handler);
    }
  });

  // Assemble dropdown
  dropdown.appendChild(search);
  dropdown.appendChild(list);
  document.body.appendChild(dropdown);

  // Focus search input
  search.focus();
}

async function selectRelatedItem(clickedItemId, addedItemId, dropdown) {
  const searVal = search.value.trim();
  const typeVal = typeFilter.value;
  const res = await fetch
  (`${serverIP}/add-related-to-prod?clickedItemId=${clickedItemId}&` +
  `addedItemId=${addedItemId}&searVal=${searVal}&typeVal=${typeVal}`);
  const data = await res.json();
  if (data.exists) return alert('Already exists');
  if (data.both) return alert(`Can't exists in both main and related items`);
  dispRelProds(data.relProds);
  dropdown.remove();
}

async function delRelIt(prodId, deletedId, text, popup, e) {
  const result = await Swal.fire({
    title: "Are you sure to delete it?",
    text,
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Yes, delete it!",
    cancelButtonText: "Cancel",
    customClass: {
      popup: 'custom-popup',
    },
  });
  if (!result.isConfirmed) return;
  const searVal = search.value.trim();
  const typeVal = typeFilter.value;
  const res = await fetch(`${serverIP}/delete-rel-item?prodId=${prodId}` + 
  `&deletedId=${deletedId}&searVal=${searVal}&typeVal=${typeVal}`);
  const data = await res.json();
  const relProds = data.relProds;
  dispRelProds(relProds);

  if (popup) {
    const tarLi = e.target.closest('li');
    tarLi.remove();
  }
}

async function showRelIts(id) {
  const res = await fetch(`${serverIP}/get-one-rel-items?id=${id}`);
  const data = await res.json();
  const relProd = data.relProd;
  if (!relProd) return;
  relProd.relatedItems.sort((a, b) => Number(a.dis_or) - Number(b.dis_or));
  const items = relProd.relatedItems;

  let modal = document.getElementById('relItemsModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'relItemsModal';
    modal.className = 'show-modal';
    modal.innerHTML = `
      <div class="show-modal-content" id="relItemsModalContent"></div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener('click', function(e) {
      if (e.target === modal) {
        modal.style.display = 'none';
      }
    });
  }

  const mainItem = relProd.name;
  const html = `
  <h2>${mainItem}</h2>
  <div class="modal-items-scroll">
    <ul class="related-items-list">
      ${items.map(i => `
        <li class="related-item">
          <span>${i.fName}</span>
          <i class="fa fa-trash related-item-trash"
            onclick="delRelIt(${id}, ${i.id}, '${i.fName}', 'popup', event)"></i>
        </li>
      `).join('')}
    </ul>
  </div>
  <button class="show-modal-close" onclick="document.getElementById('relItemsModal').style.display='none'">Close</button>
  `;
  document.getElementById('relItemsModalContent').innerHTML = html;
  modal.style.display = 'flex';
}