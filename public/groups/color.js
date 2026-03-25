const addBrandButt = document.querySelector('.add-item-div5');
const tableTbody = document.querySelector('.table-tbody');
const brandList = [];
const searchInp = document.querySelector('.search-inp5');
const tableDiv = document.querySelector('.table-div');
const cleanInpIcon = document.querySelector('.fa-times-circle');
const altImg = '../imgs/QM.png';

window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    window.location.reload();
  }
});

addBrandButt.addEventListener('click', async () => {
  const response = await fetch(`${serverIP}/color-get`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      color: 'Color'
    })
  })
  const addResp = await response.json();
  const colors = addResp.colors;
  fetchColors(colors);
})

function useLoadingIcon() {
 tableTbody.innerHTML = `
  <div class="spinner-container">
    <div class="spinner color-spinner"></div>
  </div>
  `
}

async function fetchColorsOnce() {
  useLoadingIcon();
  const response = await fetch(`${serverIP}/color`);
  const colors = await response.json();
  fetchColors(colors);
}

fetchColorsOnce();

function fetchColors(colors) {
  brandList.length = 0;
  const scrollPosition = tableDiv.scrollTop;
  tableTbody.innerHTML = '';
  colors.sort((a, b) => b.id - a.id)
  for(const [index, color] of colors.entries()) {
    let bg = color.BG;
    const id = color.id;
    if (!bg) bg = altImg
    const newRow = document.createElement('tr');
    newRow.innerHTML = `
      <td class="index-td">${index + 1} </td>
      <td class="brand-id-td"  style="display: none;">${id}</td>
      <td class="brand-name-td" onclick="editBrand(event)">
        <span class="brand-name-span">${color.name}</span>
      </td>
      <td>
        <span>
          <img class="color-img" onclick="displayImg(this, event)" src="${bg}">
        </span>
        <span class="img-edit" onclick="editImg(this, event, ${id})">Edit</span>
      </td>
      <td>
        <i class="fas fa-trash delete-icon" onclick="deleteColor(event)"></i>
      </td>
    `
    tableTbody.appendChild(newRow);
    brandList.push(newRow);

    const img = newRow.querySelector('.color-img');
    img.onerror = function() {
      this.src = altImg;
    };
  }
  tableDiv.scrollTop = scrollPosition;
  applyCombinedFilters();
}

function displayImg(img, e) {
  e.stopPropagation();

  const overlay = document.createElement('div');
  overlay.className = 'color-img-overlay';

  const popupImg = document.createElement('img');
  popupImg.src = img.src;
  popupImg.className = 'color-img-popup';
  popupImg.alt = 'Color Preview';

  // Close on click
  overlay.addEventListener('click', () => {
    document.body.removeChild(overlay);
  });

  overlay.appendChild(popupImg);
  document.body.appendChild(overlay);
}

async function editImg(editEl, e, id) {
  e.stopPropagation();

  // Get the old image URL from the DOM (current image src)
  let oldImgUrl = '';
  try {
    oldImgUrl = editEl.closest('tr').querySelector('.color-img').src;
  } catch (err) {
    oldImgUrl = '';
  }

  // Create a hidden file input
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.style.display = 'none';
  document.body.appendChild(fileInput);

  fileInput.addEventListener('change', async () => {
    if (!fileInput.files || fileInput.files.length === 0) {
      document.body.removeChild(fileInput);
      return;
    }
    const file = fileInput.files[0];
    const formData = new FormData();
    if (oldImgUrl) {
      formData.append('oldImageUrl', oldImgUrl);
    }
    formData.append('image', file);
    formData.append('id', id);

    try {
      // Upload image to server
      const response = await fetch(`${serverIP}/api/upload-image`, {
        method: 'POST',
        body: formData
      });
      const data = await response.json();
      if (!data.success || !data.url) {
        alert('Upload failed.');
        document.body.removeChild(fileInput);
        return;
      }
      // Update the color's BG in the database
      const updateRes = await fetch(`${serverIP}/upd-img_url/${id}?newUrl=${encodeURIComponent(data.url)}`);
      // Optionally check updateRes.json().success if needed
      // Update the image in the UI
      const tarImg = editEl.closest('tr').querySelector('.color-img');
      tarImg.src = data.url;
    } catch (err) {
      alert('Error uploading image.');
    }
    document.body.removeChild(fileInput);
  });

  // Trigger the file picker
  fileInput.click();
}

async function clickDoneBtn(overlay, id, newUrl, editEl) {
  await fetch(`${serverIP}/upd-img_url/${id}?newUrl=${newUrl}`);
  const tarImg = editEl.closest('.brand-name-td').querySelector('.color-img');
  tarImg.src = newUrl;
  document.body.removeChild(overlay);
}

async function deleteColor(event) {
  const id = parseInt(event.target.closest('tr').querySelector('.brand-id-td').innerHTML);
  const response = await fetch(`${serverIP}/color-get/${id}`, {method: 'DELETE'});
  const delResp = await response.json();
  if(delResp.color === 'exists')
    return Toastify({
      text: `You can't delete this color, because it's used.`,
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
      text: `You can't delete this color, because it's a default color.`,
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
  const colors = delResp.colors;
  fetchColors(colors);
}

function editBrand(event) {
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
    brandSpan.innerHTML = newInp.value.trim() || oldValue;
    const id = Number(event.target.closest('tr').querySelector('.brand-id-td').innerHTML);
    const response = await fetch(`${serverIP}/color-check/${id}?newName=${newName}`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        name: newInp.value.trim()
      })
    })
    const updatResp = await response.json();
    if (updatResp.color === 'exists') {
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
  if (e.target.classList.contains('brand-span5')) {
    document.body.classList.add('animate-out');
    setTimeout(() => {
      window.location.href = 'brand.html';
    }, 200)
  }
  else if (e.target.classList.contains('model-span5')) {
    document.body.classList.add('animate-out');
    setTimeout(() => {
      window.location.href = 'model.html';
    }, 200)
  }
  else if (e.target.classList.contains('category-span5')) {
    document.body.classList.add('animate-out');
    setTimeout(() => {
      window.location.href = 'category.html';
    }, 200)
  }
  else if (e.target.classList.contains('quality-span5')) {
    document.body.classList.add('animate-out');
    setTimeout(() => {
      window.location.href = 'quality.html';
    }, 200)
  }
  else if (e.target.classList.contains('color-span5')) {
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