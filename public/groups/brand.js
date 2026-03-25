const addBrandButt = document.querySelector('.add-item-div');
const tableTbody = document.querySelector('.table-tbody');
const brandList = [];
const searchInp = document.querySelector('.search-inp');
const tableDiv = document.querySelector('.table-div');
const cleanInpIcon = document.querySelector('.fa-times-circle');

window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
  window.location.reload();
  }
});

addBrandButt.addEventListener('click', async () => {
  const response = await fetch(`${serverIP}/brand-get?${worQuer()}`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      name: 'Brand',
    })
  })
  const addResp = await response.json();
  const brands = addResp.brands;
  fetchcategories(brands);
})

function useLoadingIcon() {
 tableTbody.innerHTML = `
  <div class="spinner-container">
    <div class="spinner brand-spinner"></div>
  </div>
  `
}

async function fetchAllBrandsOnce() {
  useLoadingIcon();
  const response = await fetch(`${serverIP}/brand`);
  const brands = await response.json();
  fetchcategories(brands);
}

fetchAllBrandsOnce();

function fetchcategories(brands) {
  brandList.length = 0;
  const scrollPosition = tableDiv.scrollTop;
  tableTbody.innerHTML = '';
  brands.sort((a, b) => b.id - a.id);
  
  for(const [index, brand] of brands.entries()) {
    const newRow = document.createElement('tr');
    newRow.innerHTML = `
      <td class="index-td">${index + 1} </td>
      <td class="brand-id-td">${brand.id}</td>
      <td class="brand-name-td" onclick="editBrand(event)">
        <span class="brand-name-span">${brand.name}</span>
      </td>
      <td>
        <i class="fas fa-trash delete-icon" onclick="deleteBrand(event)"></i>
      </td>
    `
    tableTbody.appendChild(newRow);
    brandList.push(newRow);
  }
  applyCombinedFilters();
  tableDiv.scrollTop = scrollPosition;
}

async function deleteBrand(event) {
  const id = parseInt(event.target.closest('tr').querySelector('.brand-id-td').innerHTML);
  const response = await fetch(`${serverIP}/brand-get/${id}?${worQuer()}`, {method: 'DELETE'});
  const delResp = await response.json();
  if (delResp.brand === 'exists')
  return Toastify({
    text: `You can't delete this brand, because it's used.`,
    duration: 2000,
    gravity: 'top', // or 'top'
    position: 'center', // or 'right', 'center'
    style: {
      background: 'rgb(154, 59, 59)',
      borderRadius: '10px',
    },
    stopOnFocus: true,
  }).showToast();
  else if (delResp.defId === 0)
    return Toastify({
      text: `You can't delete this brand, because it's a default brand.`,
      duration: 2000,
      gravity: 'top', // or 'top'
      position: 'center', // or 'right', 'center'
      style: {
      background: 'rgb(154, 59, 59)',
      borderRadius: '10px',
      },
      stopOnFocus: true,
    }).showToast();
    Toastify({
    text: `Successfully deleted!`,
    duration: 2000,
    gravity: 'top', // or 'top'
    position: 'center', // or 'right', 'center'
    style: {
      background: 'rgb(59, 154, 130)',
      borderRadius: '10px',
    },
    stopOnFocus: true,
  }).showToast();
  const brands = delResp.brands;
  fetchcategories(brands);
}

function editBrand(event) {
  const id = event.target.closest('tr').querySelector('.brand-id-td').innerHTML.trim();
  if (event.target.classList.contains('delete-icon')) {return}
  if (event.target.closest('tr').querySelector('span').querySelector('input')) {return};
  const newInp = document.createElement('input');
  newInp.className = 'newInp';
  const brandSpan = event.target.closest('tr').querySelector('span');
  const oldValue = brandSpan.innerHTML;
  brandSpan.innerHTML ='';
  newInp.value = oldValue;
  brandSpan.appendChild(newInp);
  newInp.focus();
  newInp.select();

  newInp.addEventListener('blur', async () => {
    if (oldValue === newInp.value.trim()) {return brandSpan.innerHTML = newInp.value.trim() || oldValue;};
    const newName = newInp.value.trim().toLocaleLowerCase();
    const response = await fetch(`${serverIP}/brand-check/${id}?newName=${newName}&${worQuer()}&oldVal=${oldValue}`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        name: newInp.value.trim()
      })
    })
    const updatResp = await response.json();
    if (updatResp.brand === 'exists') {
      brandSpan.innerHTML = oldValue;
      return Toastify({
        text: `Not updated because it already exists!`,
        duration: 4000,
        gravity: 'top', // or 'top'
        position: 'center', // or 'right', 'center'
        style: {
          background: 'rgb(154, 62, 59)',
          borderRadius: '10px',
        },
        stopOnFocus: true,
      }).showToast();
    }
    brandSpan.innerHTML = newInp.value.trim() || oldValue;
    Toastify({
      text: `Successfully updated!`,
      duration: 1500,
      gravity: 'top', // or 'top'
      position: 'center', // or 'right', 'center'
      style: {
        background: 'rgb(59, 154, 119)',
        borderRadius: '10px',
      },
      stopOnFocus: true,
    }).showToast();
  })

  newInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {newInp.blur();}
  })
}

document.querySelector('h2').addEventListener('click', (e) => {
  if (e.target.classList.contains('brand-span')) {
    document.body.classList.add('animate-out');
    setTimeout(() => {
      window.location.href = 'brand.html';
    }, 200)
  }
  else if (e.target.classList.contains('model-span')) {
    document.body.classList.add('animate-out');
    setTimeout(() => {
      window.location.href = 'model.html';
    }, 200)
  }
  else if (e.target.classList.contains('category-span')) {
    document.body.classList.add('animate-out');
    setTimeout(() => {
      window.location.href = 'category.html';
    }, 200)
  }
  else if (e.target.classList.contains('quality-span')) {
    document.body.classList.add('animate-out');
    setTimeout(() => {
      window.location.href = 'quality.html';
    }, 200)
  }
  else if (e.target.classList.contains('color-span')) {
    document.body.classList.add('animate-out');
    setTimeout(() => {
      window.location.href = 'color.html';
    }, 200)
  }
})

function applyCombinedFilters() {
  const searchVal = searchInp.value.trim().toLowerCase();
  const filteredArray = brandList.filter(row => {
    const brandNameSpan = row.querySelector('.brand-name-td').querySelector('.brand-name-span').innerHTML.toLowerCase();
    return brandNameSpan.includes(searchVal)
  })
  tableTbody.innerHTML = '';
  filteredArray.forEach((row, index) => {
    tableTbody.appendChild(row);
    row.querySelector('.index-td').innerHTML = index + 1;
  });
}

searchInp.focus();

searchInp.addEventListener('input', function() {
  applyCombinedFilters();
  cleanInpIcon.style.display = searchInp.value !== '' ? 'block' : 'none';
})

cleanInpIcon.addEventListener('click', function() {
  this.style.display = 'none';
  searchInp.value = '';
  applyCombinedFilters();
})
