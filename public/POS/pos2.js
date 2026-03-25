const socket = isLocal
  ? io(`http://localhost:3001`)
  : io("https://ipower-website-zaid.up.railway.app");

const squareContainer = document.querySelector('.square-item-container-div');
const tableTbody = document.querySelector('.pos-invoice-table').getElementsByTagName('tbody')[0];
let currentInvoiceArrey = [];
const customDropdwon = document.querySelector('.customDropdwon');
const deliveryCustomDropdwon = document.querySelector('.delivery-customDropdwon');
const categoryCustomDropdwon = document.querySelector('.category-customDropdwon');
const customerInp = document.querySelector('.customer-inp');
const deliveryInp = document.querySelector('.delivery-inp');
const categoryInp = document.querySelector('.category-inp');
customerInp.setAttribute('data-id', 1);
deliveryInp.setAttribute('data-id', 1);
const inputContainerDiv = document.querySelector('.input-container-div');
const categoryInputContainerDiv = document.querySelector('.category-input-container-div');
const deliveryInputContainerDiv = document.querySelector('.delivery-input-container-div');
const customerListArray = [];
const categoryListArray = [];
const deliveryListArray = [];
const noteInp = document.querySelector('.note-inp');
const totalSpan = document.querySelector('.total-span');
const netTotalSpan = document.querySelector('.net-total-span');
const totalQuantitySpan = document.querySelector('.total-quantity-span');
const clearInpIcon = document.querySelector('.fa-times-circle');
const itemList = [];
const loanCheckbox = document.getElementById('loan-checkbox');
const invoiceCheckbox = document.getElementById('invoice-checkbox');
const totalProfitSpan = document.querySelector('.total-profit');
const priceSelect = document.querySelector('.price-select');
const searchItemInp = document.querySelector('.search-item-inp');
searchItemInp.focus();
const pageInp = document.querySelector('.page-inp');
pageInp.value = 50;
const discriptionModels = document.querySelector('.discriptionModels');
const languageSelect = document.querySelector('.langause-select');
const workerNamesDiv = document.querySelector('.worker-names-div');
let isCategoryDropdown;

confirmBeforeLeavingPage();

function saveCurrInvToLocalStorage() {
  return;
  const items = currentInvoiceArrey.map(row => {
    const qr = (cls) => row.querySelector(cls).innerHTML;
    return {
      id: qr('.id-span'),
      boxId: qr('.box-id-td'),
      name: qr('.item-name-span'),
      qnt: qr('.quantity-td'),
      price: qr('.price-td'),
      tarInv: qr('.target-inv-td'),
      total: qr('.total-td'),
    };
  })
  localStorage.setItem('currInvDetail', JSON.stringify({ priceLev: priceSelect.value, customer: customerInp.value }));
  localStorage.setItem('currInv', JSON.stringify(items));
}

const savedInv = JSON.parse(localStorage.getItem('currInv')) || [];
const invData = JSON.parse(localStorage.getItem('currInvDetail')) || [];
if (savedInv) {
  // savedInv.forEach(i => {
  //   consol(i.id, i.name, Number(i.qnt), parseFloat(i.price), i.boxId || '', i.sku || '')
  //   createNewRow(Number(i.id), i.name, Number(i.qnt), parseFloat(i.price), i.boxId || '', i.sku || '');
  // })

  // renderInvoiceTable();
}

document.addEventListener('keydown', async (e) => {
  if (e.key === 'Enter') {
    // consol(data.filtInvs)
  }
})

//square divs here
const squareContainerArray = [];
let latestFetchId = 0;
let isWorkersFetched;
let profits;
let byModel = false;
async function fetchItems() {
  const thisFetchId = ++latestFetchId; // Increment global fetch ID

  const scrollPosition = squareContainer.scrollTop;
  const page = pageInp.value === '' ? 50 : Number(pageInp.value);
  squareContainerArray.length = 0;
  squareContainer.innerHTML = `
  <div class="spinner-container">
    <div class="spinner"></div>
  </div>`;
  const search = searchItemInp.value.trim();
  const categoryInpVal = categoryInp.value.replace(/\+/g, 'plus');
  const url = `${serverIP}/itemsFilter-extra?limit=${page}&search=${search}&categoryDivVal=${categoryInpVal}&byModel=${byModel}`;
  const response = await fetch(url);
  const itemResp = await response.json();

  if (thisFetchId !== latestFetchId) return;

  squareContainer.innerHTML = '';
  const filtItems = itemResp.items;
  const stockItems = itemResp.stockItems;
  const uniItems = itemResp.uniItems;
  profits = itemResp.profits;

  if (!isWorkersFetched) fetchWorkers(itemResp.workers);
  filtItems.forEach(i => {
    let totalPendQnt = 0;
    const id = i.id;
    const tarItems = stockItems.filter(item => item.itemId === id);
    tarItems.forEach(item => {
      totalPendQnt += item.quantity
    })
    // if (item.disable === 'checked') return;
    if (i.disable === 'checked' && i.noExcel === 'checked') return;
    const newDiv = document.createElement('div');
    newDiv.className = 'square-item-div';
    newDiv.innerHTML = `
      ${i.img_url ? `<img src="${i.img_url}" class="item-img" onerror="this.style.display = 'none'">` : ''}
      <span class="brand-span">${i.brand_name}</span>
      <span class="model-span">${i.model_name} ${i.color_name}</span>
      <span class="quality-span">${i.quality_name}</span>
      <span class="category-span">${i.category_name}</span>
      <span class="quantity-span">${i.quantity}${totalPendQnt !== 0 ? (' + ' + totalPendQnt) : ''}</span>
      <span class="price-one-span" onclick="showPrice(event, 'div')">${formatNumber(parseFloat(i.priceOne))} IQD</span>
      <span class="id-span">${i.id}</span>
      <span class="box-id-span" style="display: none;">${i.boxId === null ? '' : i.boxId}</span>
      <span class="sku-span">${i.SKU === null ? '' : i.SKU}</span>
      <span class="discription-span" style="display: none;">${i.discription || ''}</span>
      <span class="boxId-span">${i.boxId === null ? '' : i.boxId.split(' ')[0]}</span>
    `;
    /* See I hided the display of item.itemId */
    squareContainerArray.push(newDiv);
    squareContainer.appendChild(newDiv);
    newDiv.querySelector('.boxId-span').style.color = i.boxId ? `${i.boxId.split(' ')[1]}` : '';
    newDiv.style.backgroundColor = `${i.ball}`
    const boxIdSpan = newDiv.querySelector('.boxId-span');
    boxIdSpan.style.backgroundColor = boxIdSpan.innerHTML.trim() === '' ? 'transparent' : '';
    itemList.push(i);
    const qntSpan = newDiv.querySelector('.quantity-span');
    if (qntSpan.innerHTML.split('+')[0].trim() === '0') {
      newDiv.querySelector('.quantity-span').style.backgroundColor = 'rgb(211, 39, 39)';
      newDiv.querySelector('.quantity-span').style.color = 'white';
    };
    if (i.universal_id && i.disable === 'checked') {
      const tarUniIt = uniItems.find(it => it.id === i.universal_id);
      qntSpan.innerHTML = tarUniIt.model_name;
      const qntSpSty = qntSpan.style;
      qntSpSty.background = 'rgba(3, 120, 58, 1)';
      qntSpSty.fontSize = '17px';
      newDiv.setAttribute('uni-item', 1);
    }
  });
  squareContainerArray.forEach(squareItem => {
    squareItem.addEventListener('click', async (e) => {
      invoiceCheckbox.checked ? '' : searchItemInp.select();
      if (e.target.matches('.price-one-span')) return;
      if (squareItem.getAttribute('uni-item') === '1') {
        const id = squareItem.querySelector('.id-span').innerHTML;
        const res = await fetch(`${serverIP}/fetch-item-fullName?id=${id}`);
        const data = await res.json();
        searchItemInp.value = data.item.universal_id;
        return searchItemInp.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const targettedItemIdHTML = e.target.closest('div').querySelector('.id-span').innerHTML;
      const targettedBoxIdHTML = e.target.closest('div').querySelector('.box-id-span').innerHTML;
      const targettedSkuHTML = e.target.closest('div').querySelector('.sku-span').innerHTML;
      const brandSpanHTML = e.target.closest('div').querySelector('.brand-span').innerHTML;
      const modelSpanHTML = e.target.closest('div').querySelector('.model-span').innerHTML;
      const categorySpanHTML = e.target.closest('div').querySelector('.category-span').innerHTML;
      const qualitySpanHTML = e.target.closest('div').querySelector('.quality-span').innerHTML;
      let quantitySpanHTML = 1;
      const priceOneSpanHTML = e.target.closest('div').querySelector('.price-one-span').innerHTML;
      const squareTargetItemQuantity = parseInt(e.target.closest('div').querySelector('.quantity-span').innerHTML);
      if (squareTargetItemQuantity === 0) {
        return Toastify({
          text: `This item is out of stock`,
          duration: 3000,
          gravity: 'top', // or 'top'
          position: 'center', // or 'right', 'center'
          style: {
            background: 'rgb(154, 59, 59)',
            borderRadius: '10px',
          },
          stopOnFocus: true,
        }).showToast();
      }
      let itemFound = false;
      currentInvoiceArrey.forEach(tr => {
        const idTdHTML = tr.querySelector('td.id-td').querySelector('.id-span').innerHTML;
        let totalTd = tr.querySelector('td.total-td');
        totalTdHTML = parseFloat(totalTd.innerHTML)
        let priceTd = tr.querySelector('td.price-td');
        priceTdHTML = parseFloat(priceTd.innerHTML)
        let quantityTd = tr.querySelector('td.quantity-td');
        let quantityTdHTML = parseInt(quantityTd.innerHTML);

        if (targettedItemIdHTML === idTdHTML) {
          if (squareTargetItemQuantity === quantityTdHTML) {
            Toastify({
              text: `This item is out of stock`,
              duration: 3000,
              gravity: 'top', // or 'top'
              position: 'center', // or 'right', 'center'
              style: {
                background: 'rgb(154, 59, 59)',
                borderRadius: '10px',
              },
              stopOnFocus: true,
            }).showToast();
            itemFound = true; return
          }
          quantityTdHTML += 1;
          quantityTd.innerHTML = quantityTdHTML;
          totalTdHTML = quantityTdHTML * priceTdHTML;
          totalTd.innerHTML = totalTdHTML;

          itemFound = true;
          tr.classList.add('quantity-change');
          setTimeout(() => {
            tr.classList.remove('quantity-change');
          }, 300);
          tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      })
      if (!itemFound) {
        const name = `${brandSpanHTML} ${modelSpanHTML} ${categorySpanHTML} ${qualitySpanHTML}`;
        createNewRow(targettedItemIdHTML, name, quantitySpanHTML, parseFloat(priceOneSpanHTML), targettedBoxIdHTML, targettedSkuHTML);
      }
      renderInvoiceTable();
    })
    squareItem.addEventListener('touchstart', function () { squareItem.classList.add('active'); }, { passive: true })
    squareItem.addEventListener('touchend', function () { squareItem.classList.remove('active'); })
    squareItem.addEventListener('mousedown', function () { squareItem.classList.add('active'); })
    squareItem.addEventListener('mouseup', function () { squareItem.classList.remove('active'); })
    squareItem.addEventListener('mouseleave', function () { squareItem.classList.remove('active'); })
  });
  priceSelect.dispatchEvent(new CustomEvent('change', {
    detail: {
      profits: itemResp.profits,
      isCategoryDropdown
    }
  }));
  isCategoryDropdown = false;
  squareContainer.scrollTop = scrollPosition;
  if (searchItemInp.value.trim() === '') {
    discriptionModels.innerHTML = '';
  } else {
    addDiscription(filtItems);
  }
  searchItemInp.value.trim() !== '' ? addDiscription(filtItems) : discriptionModels.innerHTML = '';
}

fetchItems();

pageInp.addEventListener('keydown', function (e) {
  if (e.key === 'Enter') { isCategoryDropdown = true; fetchItems(); }
})

function showPrice(event, position) {
  const itemId = position === 'row' ? Number(event.target.closest('tr').querySelector('.id-td').querySelector('.id-span').innerHTML) : position === 'div' ? Number(event.target.closest('.square-item-div').querySelector('.id-span').innerHTML) : '';
  const targetItem = itemList.find(item => item.id === itemId);
  // const buyPriceNum = Number(targetItem.buyPrice);
  // const buyPrice = buyPriceNum.toString();

  const itemName = position === 'row' ? event.target.innerText : position === 'div' ?
    (event.target.closest('.square-item-div').querySelector('.brand-span').innerHTML + ' ' +
      event.target.closest('.square-item-div').querySelector('.model-span').innerHTML + ' ' +
      event.target.closest('.square-item-div').querySelector('.category-span').innerHTML + ' ' +
      event.target.closest('.square-item-div').querySelector('.quality-span').innerHTML) : ''

  // const transformedPrice = buyPrice
  // .replace(/1/g, 'F')
  // .replace(/2/g, 'C')
  // .replace(/3/g, 'H')
  // .replace(/4/g, 'P')
  // .replace(/5/g, 'B')
  // .replace(/6/g, 'D')
  // .replace(/7/g, 'L')
  // .replace(/8/g, 'Q')
  // .replace(/9/g, 'V')
  // .replace(/0/g, 'K');
  const transformedPrice = '';
  const boxId = event?.target?.closest('tr')?.querySelector('.box-id-td')?.innerHTML;
  // Show a toast notification
  Toastify({
    text: `${itemName}: ${transformedPrice} / ${boxId === 'null' ? '' : boxId || ''}`,
    duration: 3000,
    gravity: 'bottom', // or 'top'
    position: 'left', // or 'right', 'center'
    style: {
      background: 'rgb(53, 122, 104)',
      borderRadius: '10px',
    },
    stopOnFocus: true,
  }).showToast();
}

function createNewRow(id, name, qnt, price, boxId, sku) {
  const newTr = document.createElement('tr');
  newTr.className = 'newRow-tr';
  newTr.innerHTML = `
    <td class="id-td">
      <span class="id-span">${id}</span>
    </td>
    <td class="box-id-td">${boxId}</td>
    <td class="name-td" onclick="showPrice(event, 'row')">
      <span class="item-name-span">${name}</span>
      <span class="item-inf-span">${boxId} ${sku}</span>
    </td>
    <td class="quantity-td">${qnt}</td>
    <td class="price-td">${price} IQD</td>
    <td class="target-inv-td"></td>
    <td class="total-td">${Number(qnt * price)}</td>
    <td class="delete-td">
    <i class="fas fa-trash delete-row-icon"></i>
    </td>
  `;

  currentInvoiceArrey.push(newTr);
}

tableTbody.addEventListener('click', (e) => {
  if (e.target.classList.contains('delete-row-icon')) {
    const targetRow = e.target.closest('tr');
    const targettedRowTableId = targetRow.querySelector('td.id-td').querySelector('.id-span').innerHTML;

    const index = currentInvoiceArrey.findIndex(item => item.querySelector('td.id-td').querySelector('.id-span').innerHTML === targettedRowTableId);
    if (index !== -1) {
      currentInvoiceArrey.splice(index, 1);
    }
    renderInvoiceTable();
    updateTotal();
  }
});

function renderInvoiceTable() {
  tableTbody.innerHTML = '';
  [...currentInvoiceArrey].reverse().forEach(item => {
    tableTbody.appendChild(item)
  });

  tableTbody.querySelectorAll('.quantity-td').forEach(quantityTd => {
    quantityTd.addEventListener('click', (e) => {
      const targetTd = e.target;
      const priceTd = targetTd.closest('tr').querySelector('.price-td');
      const totalTd = targetTd.closest('tr').querySelector('.total-td');

      if (targetTd.querySelector('input')) return;

      const oldValue = targetTd.innerHTML
      const newInp = document.createElement('input');
      newInp.type = 'number';
      newInp.addEventListener('keydown', (e) => {
        if (['-', 'ArrowUp', 'ArrowDown', 'e', 'E'].includes(e.key)) { e.preventDefault() };
      })
      newInp.value = oldValue;
      newInp.className = 'quantity-inp';
      targetTd.innerHTML = '';
      targetTd.appendChild(newInp);
      newInp.focus();
      newInp.select();

      newInp.addEventListener('blur', async () => {
        const itemId = targetTd.closest('tr').querySelector('.id-td').querySelector('.id-span').innerHTML;
        const response = await fetch(`${serverIP}/get-item-qnt/${itemId}`);
        const targetItem = await response.json();
        if (parseInt(newInp.value) > targetItem.quantity || parseInt(newInp.value) === 0) {
          Toastify({
            text: `This is an invalid quantity`,
            duration: 2500,
            gravity: 'top', // or 'top'
            position: 'center', // or 'right', 'center'
            style: {
              background: 'rgb(154, 59, 59)',
              borderRadius: '10px',
            },
            stopOnFocus: true,
          }).showToast();
          return
        }

        targetTd.innerHTML = newInp.value.replace(/[^0-9]/g, '') || 1;
        totalTd.innerHTML = (parseInt(targetTd.innerHTML) * Number(priceTd.innerHTML.replace(/,/g, '').split(' ')[0])).toLocaleString();
        updateTotal();
        searchItemInp.select();
        renderInvoiceTable();
      });

      newInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          newInp.blur();
        }
      })
      quantityTd.closest('tr').classList.remove('insif');
    })
  });

  tableTbody.querySelectorAll('.price-td').forEach((priceTd) => {
    priceTd.addEventListener('click', (e) => {
      const targetTd = e.target;
      const quantityTd = targetTd.closest('tr').querySelector('.quantity-td');
      const totalTd = targetTd.closest('tr').querySelector('.total-td');

      if (targetTd.querySelector('input')) {
        return
      }
      const oldValue = targetTd.innerHTML.replace(/,/g, '').split(' ')[0];
      const newInp = document.createElement('input');
      newInp.type = 'number';
      newInp.addEventListener('keydown', (e) => {
        if (['-', 'ArrowUp', 'ArrowDown', 'e', 'E'].includes(e.key)) { e.preventDefault() };
      })
      newInp.value = oldValue;
      newInp.className = 'price-inp';
      targetTd.innerHTML = '';
      targetTd.appendChild(newInp);
      newInp.focus();
      newInp.select();

      newInp.addEventListener('blur', () => {
        targetTd.innerHTML = Number(newInp.value.trim()).toLocaleString() + ' IQD';
        const total = parseFloat(quantityTd.innerHTML) * targetTd.innerHTML.replace(/,/g, '').split(' ')[0];
        totalTd.innerHTML = Number(total).toLocaleString();
        updateTotal();
        searchItemInp.select();
        renderInvoiceTable();
      });

      newInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          newInp.blur();
        }
      })
    })
  })
  saveCurrInvToLocalStorage();
  updateTotal();
};

function updateTotal() {
  let total = 0;
  let netTotal = 0;
  let totalProfit = 0;
  const totalSpan = document.querySelector('.total-span');
  let netTotalSpan = document.querySelector('.net-total-span');
  const discountSpan = document.querySelector('.discount-span');
  const discountInp = document.querySelector('.discount-inp');
  const totalProfitSpan = document.querySelector('.total-profit');
  const discountInpVal = parseFloat(discountInp.value) || 0;

  const totalQuantitySpan = document.querySelector('.total-quantity-span');
  let totalQuantitySpanHTML = parseInt(totalQuantitySpan.innerHTML);
  totalQuantitySpanHTML = 0;

  if (currentInvoiceArrey.length !== 0) {
    currentInvoiceArrey.forEach(item => {
      const totalTd = item.querySelector('.total-td');
      total += Number(totalTd.innerHTML.replace(/,/g, ''));
      totalSpan.innerHTML = total.toLocaleString();

      totalQuantitySpanHTML += parseInt(item.querySelector('.quantity-td').innerHTML);
      totalQuantitySpan.innerHTML = totalQuantitySpanHTML;

      const itemId = Number(item.querySelector('.id-span').innerHTML);
      const targetItem = itemList.find(item => Number(item.id) === itemId);
      totalProfit += (Number(targetItem.buyPrice) * Number(item.querySelector('.quantity-td').innerHTML.replace(/,/g, '')));
    })
    netTotal = total - discountInpVal;
    netTotalSpan.innerHTML = netTotal.toLocaleString();

    totalProfitSpan.innerHTML = Number(netTotal - totalProfit).toLocaleString()
      .replace(/0/g, 'F')
      .replace(/1/g, 'C')
      .replace(/2/g, 'H')
      .replace(/3/g, 'P')
      .replace(/4/g, 'B')
      .replace(/5/g, 'D')
      .replace(/6/g, 'L')
      .replace(/7/g, 'Q')
      .replace(/8/g, 'V')
      .replace(/9/g, 'K');
  } else if (currentInvoiceArrey.length === 0) {
    totalSpan.innerHTML = 0;
    discountSpan.innerHTML = 0;
    netTotalSpan.innerHTML = 0;
    discountInp.value = 0;
    totalQuantitySpan.innerHTML = 0;
    totalProfitSpan.innerHTML = '';
  }
};

const discountSpan = document.querySelector('.discount-span');
const discountButt = document.querySelector('.discount-butt');
const modalContainerDiv = document.querySelector('.modal-container-div');
const modalContainerContentDiv = document.querySelector('.modal-container-content-div');
discountButt.addEventListener('click', (e) => {
  const discountInp = modalContainerContentDiv.querySelector('.discount-inp');
  discountInp.value = parseFloat(discountSpan.innerHTML.replace("-", ""))
  modalContainerDiv.classList.add('show');
  setTimeout(() => {
    discountInp.focus();
    discountInp.select();
  }, 50);
  const applyDiscountButt = modalContainerContentDiv.querySelector('.apply-discount-butt');

  function applyDiscount() {
    const discountInpVal = parseFloat(modalContainerContentDiv.querySelector('.discount-inp').value);
    let totalSpan = document.querySelector('.total-span');
    const discountSpan = document.querySelector('.discount-span');
    const netTotal = document.querySelector('.net-total-span');
    if (currentInvoiceArrey.length !== 0 && !isNaN(discountInpVal)) {
      netTotal.innerHTML = (Number(totalSpan.innerHTML.replace(/,/g, '')) - parseFloat(discountInpVal)).toLocaleString();
      discountSpan.innerHTML = '-' + parseFloat(discountInpVal);
      modalContainerDiv.classList.remove('show');
      if (discountInpVal === 0) {
        discountSpan.innerHTML = 0;
      }
    } else {
      modalContainerDiv.classList.remove('show');
      discountInp.value = 0;
    }
    updateTotal();
  };

  applyDiscountButt.addEventListener('click', applyDiscount);

  discountInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      applyDiscount()
    }
  })
  modalContainerContentDiv.querySelector('.close-sign-span').addEventListener('click', () => {
    modalContainerDiv.classList.remove('show');
  });

  modalContainerDiv.addEventListener('click', (e) => {
    if (e.target.className === 'modal-container-div show') {
      modalContainerDiv.classList.remove('show');
    };
  });
});

let StockentryInvoices;
async function fetchStockInvs() {
  const response2 = await fetch(`${serverIP}/stockentinvs`);
  const allStockentryInvoices = await response2.json();
  StockentryInvoices = allStockentryInvoices;
}

function resetTrBackground() {
  Array.from(tableTbody.children).forEach(i => i.style.background = '');
}

const payButt = document.querySelector('.pay-butt');
payButt.addEventListener('click', async () => {
  if (inputContainerDiv.style.display === '') {
    Toastify({
      text: `Please Select a customer for a loan`,
      duration: 4000,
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
  for (const tr of currentInvoiceArrey) {
    resetTrBackground();

    if (tr.querySelector('.quantity-td input') || tr.querySelector('.price-td input')) {
      Toastify({
        text: `Please check ${tr.querySelector('.name-td').querySelector('.item-name-span').innerHTML}`,
        duration: 3000,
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
  }
  const ids = currentInvoiceArrey.map(tr => Number(tr.querySelector('.id-span').innerHTML));
  const duplicates = ids.filter(
    (id, index) => ids.indexOf(id) !== index
  );
  if (duplicates.length) {
    for (const tr of currentInvoiceArrey) {
      const id = Number(tr.querySelector('.id-span').innerHTML);
      const name = tr.querySelector('.item-name-span').innerHTML.trim();
      if (duplicates.includes(id)) {
        Array.from(tableTbody.children).filter(child => Number(child.querySelector('.id-span').innerHTML) === id).
          forEach(ch => ch.style.background = 'rgb(0, 0, 0)')

        const times = duplicates.filter(i => i === id).length + 1;

        Toastify({
          text: `${name} (${times}) times is repeated`,
          duration: 3000,
          gravity: 'top', // or 'top'
          position: 'center', // or 'right', 'center'
          style: {
            background: 'rgb(154, 59, 59)',
            borderRadius: '10px',
          },
          stopOnFocus: true,
        }).showToast();

        return tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
    return
  }

  const totalQuantitySpan = document.querySelector('.total-quantity-span');
  let totalQuantitySpanHTML = parseInt(totalQuantitySpan.innerHTML);
  if (currentInvoiceArrey.length !== 0) {
    const paidItems = [...tableTbody.querySelectorAll('.newRow-tr')].map(row => {
      const id = Number(row.querySelector('.id-td').querySelector('.id-span').innerHTML);
      const sellQnt = Number(row.querySelector('.quantity-td').innerHTML);
      const name = row.querySelector('.name-td').querySelector('.item-name-span').innerHTML;
      const sellPri = Number(row.querySelector('.price-td').innerHTML.replace(/,/g, '').replace(/ IQD/g, '').trim());
      return {
        id: id,
        sellQnt: sellQnt,
        name: name,
        custId: Number(customerInp.getAttribute('data-id')), // All items only have one customer
        sellPri
      }
    });
    const itemIds = Array.from(document.querySelectorAll('tbody tr')).map(tr => tr.querySelector('.id-td .id-span').innerHTML);
    let totalSpan = document.querySelector('.total-span');
    const discountSpan = document.querySelector('.discount-span');
    let netTotalSpan = document.querySelector('.net-total-span');
    const posInvoiceData = {
      customerId: customerInp.getAttribute('data-id'),
      deliveryId: deliveryInp.getAttribute('data-id'),
      workerId: setWorker() || 1,
      total: parseFloat(totalSpan.innerHTML.replace(/,/g, '')),
      orders: 1,
      discount: parseFloat(discountSpan.innerHTML.replace(/,/g, '').replace(/-/g, '')),
      netTotal: parseFloat(netTotalSpan.innerHTML.replace(/,/g, '')),
      invStatus: 'Paid',
      totalQuantity: totalQuantitySpanHTML,
      note: noteInp.value.trim(),
      priceLevel: priceSelect.value,
      computerName: localStorage.getItem('computerVal') || '',
      itemIds: JSON.stringify(itemIds)
    };
    const loanCheckbox = document.getElementById('loan-checkbox');
    const customerId = customerInp.getAttribute('data-id');
    const loanDetail = {
      amount: parseFloat(netTotalSpan.innerHTML.replace(/,/g, '')),
      note: '',
      customer_id: customerId
    }
    payButt.disabled = true;
    payButt.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';

    const invoiceCheckbox = document.getElementById('invoice-checkbox');
    const paidItemResp = await fetch(`${serverIP}/items/pay?${worQuer()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paidItems: paidItems,
        posInvoiceData: posInvoiceData,
        loanCheckbox: loanCheckbox.checked ? true : false,
        invCheckbox: invoiceCheckbox.checked ? true : false,
        loanDetail: loanDetail,
        isInvoiceedit: false,
        newDate: getCurrentTimestamp(),
        custId: customerInp.getAttribute('data-id'),
        delId: deliveryInp.getAttribute('data-id'),
      })
    });
    const isEnoughRes = await paidItemResp.json();
    if (!isEnoughRes.success) {
      Toastify({
        text: `${isEnoughRes.itemName} is not enough left`,
        duration: 3000,
        gravity: 'top', // or 'top'
        position: 'center', // or 'right', 'center'
        style: {
          background: 'rgb(154, 59, 59)',
          borderRadius: '10px',
        },
        stopOnFocus: true,
      }).showToast();
      payButt.disabled = false;
      payButt.innerHTML = 'Pay';
      changeRowCol(isEnoughRes.itemName);
      return;
    }
    if (loanCheckbox.checked) { localStorage.setItem('showLoanToast', 'true') }
    if (invoiceCheckbox.checked) {
      localStorage.setItem('invTable', JSON.stringify(getTableDataForPDF()));

      const { customer, delivery, loanList } = isEnoughRes;
      const newInvNum = isEnoughRes.newInvNum;
      const discount = discountSpan.innerText;
      const total = totalSpan.innerText;
      const netTotal = netTotalSpan.innerText;
      const totalQuantity = totalQuantitySpan.innerText;
      localStorage.setItem('pdfData',
        JSON.stringify({
          customer, delivery, loanList, newInvNum,
          isLoanChecked: loanCheckbox.checked,
          discount, total, netTotal, totalQuantity
        })
      );

      // await printInvoice(isEnoughRes.newInvNum, customer, delivery, loanList);
    }
    location.reload(true);
  } else {
    Toastify({
      text: `Please select an item to pay`,
      duration: 3000,
      gravity: 'top', // or 'top'
      position: 'center', // or 'right', 'center'
      style: {
        background: 'rgb(154, 59, 59)',
        borderRadius: '10px',
      },
      stopOnFocus: true,
    }).showToast();
  }
});

function changeRowCol(itemName) {
  const tarTr = Array.from(tableTbody.children).find(tr => tr.querySelector('.item-name-span').innerHTML.trim() === itemName);
  tarTr.classList.add('insif');
  tarTr.scrollIntoView({ behavior: 'smooth', block: 'center' })
  setTimeout(() => {
    tarTr.classList.remove('insif');
  }, 1500);
}

async function printInvoice(invoiceId, customer, delivery, loanList) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  // Add Kurdish font
  doc.addFileToVFS("NotoNaskhArabic-Regular.ttf", font);
  doc.addFont("NotoNaskhArabic-Regular.ttf", "NotoNaskh", "normal");
  doc.setFont("NotoNaskh");

  const table = document.querySelector('.pos-invoice-table');

  let tableData = getTableDataForPDF();

  const invTable = JSON.parse(localStorage.getItem('invTable')) || [];
  const pdfData = JSON.parse(localStorage.getItem('pdfData')) || [];
  const isPayButt = invTable && invTable.length !== 0;
  if (isPayButt) tableData = invTable;

  const excludedClasses = ['item-id', 'target-inv-th', 'delete-th', 'box-id-th']; // Add more classes here
  const headers = Array.from(table.querySelectorAll('thead th'))
    .filter(th => !excludedClasses.some(cls => th.classList.contains(cls))) // Exclude matching elements
    .map(th => th.innerText.trim()); // Extract text
  const loadImage = new Promise((resolve) => {

    const img = new Image();
    img.src = '../iPower_stamp.png'; // Make sure the file is in the correct path
    img.onload = async function () {
      // Convert image to Base64 using Canvas
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const imgData = canvas.toDataURL('image/png'); // Convert to Base64

      const kurdish = languageSelect.value === 'Kurdish';
      const arabic = languageSelect.value === 'Arabic';

      const shopName = kurdish ? "پیشانگای ئایپاوەر" : arabic ? "محل ئايباور" : "iPower Shop";
      const Address = kurdish ? "هە ولیر کۆتری سە لام بینای شە هاب مۆڵ" : arabic ? "العنوان: أربيل كوتري سلام، مبنى شهـاب مول" : "Address: Erbil, Kotry Salam, Shahab Mall building";
      const invoiceNum = kurdish ? 'ژمارە ی وەسڵ' : arabic ? 'رقم فاتورة' : 'invoice Number';
      const customerName = kurdish ? 'ناوی کریار' : arabic ? 'اسم العميل' : 'Customer Name';
      const deliveryName = kurdish ? 'ناوی دلیڤە ری' : arabic ? 'اسم الدليفري' : 'Delivery Name';
      const date = kurdish ? 'بە روار' : arabic ? 'التاريخ' : 'Date';
      const total = kurdish ? 'کۆی گشتی' : arabic ? 'الإجمالي' : 'Total';
      const Discount = kurdish ? 'داشکان' : arabic ? 'الخصم' : 'Discount';
      const netTotal = kurdish ? 'کۆتایی' : arabic ? 'بعد الخصم' : 'Net Total';
      const Quantity = kurdish ? 'دانە' : arabic ? 'عدد' : 'Quantity';
      const paymentStatus = kurdish ? 'دۆخی پارە دان' : arabic ? 'حالة الدفع' : 'Payment Status';
      const Cash = kurdish ? 'نە قد' : arabic ? 'نقد' : 'Cash';
      const Qarz = kurdish ? 'قە رز' : arabic ? 'دين' : 'Debt';
      const OldBalance = kurdish ? 'حیسابی کۆن' : arabic ? 'حساب القديم' : 'Old Balance';
      const Then = kurdish ? 'کە واتە' : arabic ? 'ثم' : 'Then';
      const currentBalance = kurdish ? 'حیسابی ئیستا' : arabic ? 'الحساب الحالي' : 'Current Balance';
      const rightUpperPosition = (kurdish || arabic) ? 142 : 15;
      const leftUpperPosition = (kurdish || arabic) ? 15 : 155;
      const rightLowerPosition = (kurdish || arabic) ? 155 : 15;
      const leftLowerPosition = (kurdish || arabic) ? 15 : 155;

      // Add shop information before the table
      doc.setFontSize(18);
      doc.text(`${shopName}`, 105, 10, { align: "center" }); // Centered title
      doc.setFontSize(11);
      doc.text(`${Address}`, 105, 16, { align: "center" });
      doc.text("Phone: 0751 845 4545 - 0750 344 6261", 105, 22, { align: "center" });
      doc.text((kurdish || arabic) ? `${invoiceId === undefined ? '****' : invoiceId} :${invoiceNum}` : `${invoiceNum}: ${invoiceId === undefined ? '****' : invoiceId}`, rightUpperPosition, 30);
      doc.text((kurdish || arabic) ? `${customer.name} :${customerName}` : `${customerName}: ${customer.name}`, rightUpperPosition, 35);
      delivery.name !== 'No Delivery' ? doc.text((kurdish || arabic) ? `${delivery.name} :${deliveryName}` : `${deliveryName}: ${delivery.name}`, rightUpperPosition, 40) : '';
      doc.text((kurdish || arabic) ? `${getLatestDate()} :${date}` : `${date}: ${getLatestDate()}`, leftUpperPosition, 30);
      doc.text((kurdish || arabic) ? `${getLatestTime()}` : `${getLatestTime()}`, leftUpperPosition, 35);
      // Generate PDF table
      doc.autoTable({
        head: [headers],
        body: tableData,
        startY: delivery.name !== 'No Delivery' ? 43 : 38, // Space from top
        theme: 'grid',
        styles: { fontSize: 10, cellPadding: 2, halign: 'center', textColor: [0, 0, 0] },
        headStyles: { textColor: [255, 255, 255] },
        margin: { bottom: 30 }, // Reserve space for footer
        didDrawPage: function (data) {
          lastTableY = data.cursor.y; // Save last position of table
        },
        showHead: 'firstPage'
      });
      // Get final Y position after the table
      let finalY = lastTableY + 10;
      let pageHeight = doc.internal.pageSize.height;
      doc.addImage(imgData, 'PNG', 70, finalY, 40, 40); // (image, type, x, y, width, height)

      // If footer exceeds page, create a new page
      if (finalY + 30 > pageHeight) {
        doc.addPage();
        finalY = 20; // Reset Y position for new page
      }
      let totalBalance = 0;
      const filteredLoanList = loanList.filter(loan => loan.customer_id === customer.id);
      filteredLoanList.forEach(loan => totalBalance += Number(loan.amount));

      //
      const loanCheckbox = document.getElementById('loan-checkbox');
      let isLoanChecked = loanCheckbox.checked;
      let discVal = discountSpan.innerText;
      let totalVal = totalSpan.innerText;
      let netTotalVal = netTotalSpan.innerText;
      let totalQuantityVal = totalQuantitySpan.innerText;
      if (isPayButt) {
        isLoanChecked = pdfData.isLoanChecked;
        discVal = pdfData.discount;
        totalVal = pdfData.total;
        netTotalVal = pdfData.netTotal;
        totalQuantityVal = pdfData.totalQuantity;
      }
      //

      const discountVal = (Number(discVal.replace(/,/g, '')) * 1000).toLocaleString();

      // Add footer information **only once at the end**
      doc.text(`${total}: ${(Number(totalVal.replace(/,/g, '')) * 1000).toLocaleString()}`, rightLowerPosition, finalY);
      doc.text(`${((kurdish || arabic) && discountVal !== '0') ? '-' : ''}${Discount}: ${(kurdish || arabic) ? (discountVal.replace('-', ' ')) : discountVal}`, rightLowerPosition, finalY + 6);
      doc.text(`${netTotal}: ${(Number(netTotalVal.replace(/,/g, '')) * 1000).toLocaleString()}`, rightLowerPosition, finalY + 12);
      doc.text(`${Quantity}: ${totalQuantityVal}`, rightLowerPosition, finalY + 18);

      doc.text(`${paymentStatus}: ${!isLoanChecked ? `${Cash}` : `${Qarz}`}`, leftLowerPosition, finalY);

      let oldBalance = Number(totalBalance);
      if (!invoiceId) oldBalance = (oldBalance + Number(netTotalVal.replace(/,/g, '')));

      const updatedOldBal = isLoanChecked ? oldBalance - Number(netTotalVal.replace(/,/g, '')) : oldBalance;
      doc.text(`${OldBalance}: ${(updatedOldBal * 1000).toLocaleString()}`, leftLowerPosition, finalY + 6);

      if (isLoanChecked) {
        doc.text(`${Then}: ${((oldBalance - Number(netTotalVal.replace(/,/g, ''))) * 1000).toLocaleString()} + ${(Number(netTotalVal.replace(/,/g, '')) * 1000).toLocaleString()}`, leftLowerPosition, finalY + 12);
        doc.text(`${currentBalance}: ${isLoanChecked ? (oldBalance * 1000).toLocaleString() : (Number(totalBalance) * 1000).toLocaleString()}`, leftLowerPosition, finalY + 18);
      }

      // Create a Blob and object URL so we can set a download filename
      const pdfBlob = doc.output('blob');
      const blobUrl = URL.createObjectURL(pdfBlob);

      // Try to open a new tab/window (best if called from a user gesture)
      const newTab = window.open('', '_blank');
      if (newTab) {
        // load the PDF in that tab
        newTab.location.href = blobUrl;
      } else {
        // fallback
        window.open(blobUrl, '_blank');
      }

      // Trigger a download with a dynamic filename
      const safeName = (customer?.name || 'invoice').replace(/[\/\\?%*:|"<>]/g, '_'); // remove invalid filename chars
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = `${safeName}.pdf`; // dynamic filename here
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      // cleanup object URL after a short delay
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60 * 1000);
      resolve();
    }
  })
  await loadImage; // Wait for image loading & PDF generation
}

window.addEventListener('load', async () => {
  const invTable = JSON.parse(localStorage.getItem('invTable')) || [];
  const pdfData = JSON.parse(localStorage.getItem('pdfData')) || [];
  if (invTable && invTable.length !== 0) {
    const newInvNum = pdfData.newInvNum;
    const customer = pdfData.customer;
    const delivery = pdfData.delivery;
    const loanList = pdfData.loanList;
    await printInvoice(newInvNum, customer, delivery, loanList);

    localStorage.removeItem('invTable');
    localStorage.removeItem('pdfData');
  }
})

window.addEventListener('DOMContentLoaded', () => {
  const showToast = localStorage.getItem('showLoanToast');
  if (showToast === 'true') {
    Toastify({
      text: `Loan added!`,
      duration: 2000,
      gravity: 'top',
      position: 'center',
      style: {
        background: 'rgb(59, 154, 151)',
        borderRadius: '10px',
      },
      stopOnFocus: true,
    }).showToast();
    localStorage.removeItem('showLoanToast'); // Clean up after showing
  }
});

function getTableDataForPDF() {
  const table = document.querySelector('.pos-invoice-table');
  const rows = [...table.querySelectorAll('tbody tr')];

  const tableData = rows.map(row => {
    const excludedTds = ['.id-td', '.box-id-td', '.target-inv-td', '.delete-td'];
    const cells = [...row.querySelectorAll('td')]
      .filter(td => !excludedTds.some(sel => td.matches(sel)));

    const rowData = cells.map(td => {
      let tdVal = td.innerText; // Shuild be like this or there is errors
      const isPriceTd = td.matches('.price-td');
      const isTotTd = td.matches('.total-td');

      if (isPriceTd) tdVal = (parseFloat(td.innerHTML.replace(/,/g, '')) * 1000).toLocaleString()
      else if (isTotTd) tdVal = (parseFloat(td.innerHTML.replace(/,/g, '')) * 1000).toLocaleString();

      return tdVal;
    })
    return rowData;
  })
  return tableData;
}

document.querySelector('.fa-print').addEventListener('click', async function () {
  const custId = customerInp.getAttribute('data-id');
  const delId = deliveryInp.getAttribute('data-id');
  const response = await fetch(`${serverIP}/onlyClickInvoicePrint?custId=${custId}&delId=${delId}`);
  const getRes = await response.json();
  const { customer, delivery, loanList } = getRes;
  printInvoice(undefined, customer, delivery, loanList);
})

function formatNumber(number) {
  return number % 1 === 0 ? number.toFixed(0) : number.toFixed(3);
};

async function fetchAndSearchCusts() {
  const search = customerInp.value.trim();

  const resp = await fetch(`${serverIP}/customers-Loans-pos?search=${search}`);
  const getResp = await resp.json();

  const mappedArray = getResp.customers.map(c => {
    return { HTML: c.name, id: c.id }
  });
  const sortedCusts = sortItem(search, mappedArray, 'HTML').map(c => {
    c.name = c.HTML;
    delete c.HTML;
    return c;
  });

  fetchCustomers(sortedCusts, getResp.loans);
}

const removeIcon = document.querySelector('.customerRemoveIcon');
function fetchCustomers(customers, loans) {

  customDropdwon.innerHTML = '';
  customers.forEach((customer, index) => {
    if (customer.name === 'Customer Name') return;

    let total = 0;
    const customerLoansArray = loans.filter(loan => loan.customer_id === customer.id);
    customerLoansArray.forEach(loan => { total += Number(loan.amount) });

    if (index === 0) customerInp.placeholder = `Fast Customer (${total.toLocaleString()})`;
    const newSpan = document.createElement('span');
    newSpan.className = 'customer-span';
    newSpan.innerHTML = customer.name + ` (${total.toLocaleString()})`;

    newSpan.setAttribute('data-id', customer.id);
    customDropdwon.appendChild(newSpan);
    customerListArray.push(newSpan);

    newSpan.addEventListener('click', (e) => {
      const customerName = e.target.innerHTML;
      const attribute = e.target.getAttribute('data-id');
      clickSpan(customerName, attribute, customerInp, inputContainerDiv, removeIcon, 'customer');
    })
  })
  isCustomersFetched = true;
}

let index = -1;
let isCustomersFetched;
customerInp.addEventListener('click', async function (e) {
  inputContainerDiv.style.display = '';
  if (isCustomersFetched) return;

  fetchAndSearchCusts();
})

customerInp.addEventListener('keydown', (e) => { heilightArrow(e, customDropdwon, 'customer') });

// hide the customer dropdown
document.body.addEventListener('click', function (e) {
  if (
    !e.target.matches('.customer-inp') &&
    !e.target.matches('.customerRemoveIcon') &&
    !e.target.matches('#loan-checkbox') &&
    !e.target.matches('.pay-butt') &&
    !e.target.matches('#invoice-checkbox') &&
    !e.target.matches('label[for="invoice-checkbox"]')
  ) {
    inputContainerDiv.style.display = 'none';
    Array.from(customDropdwon.children).forEach(span => span.style.backgroundColor = '');
    index = -1;
    if (customerInp.value.trim() == '') return
  }
})
document.body.addEventListener('click', function (e) {
  if (!e.target.matches('.category-inp') && !e.target.matches('.categoryRemoveIcon')) {
    categoryInputContainerDiv.style.display = 'none';
    Array.from(categoryCustomDropdwon.children).forEach(span => span.style.backgroundColor = '');
    categoryIndex = -1;
  }
})
document.body.addEventListener('click', function (e) {
  if (!e.target.matches('.delivery-inp') && !e.target.matches('.deliveryRemoveIcon')) {
    deliveryInputContainerDiv.style.display = 'none';
    Array.from(deliveryCustomDropdwon.children).forEach(span => span.style.backgroundColor = '');
    deliveryIndex = -1;
  }
})

removeIcon.addEventListener('click', async function () {
  this.style.display = 'none';
  customerInp.value = '';
  fetchAndSearchCusts();
  customerInp.setAttribute('data-id', 1);
  const response = await fetch(`${serverIP}/customersGetProfits/${132}`);
  const getRespo = await response.json();
  const customer = getRespo.customer;
  const profits = getRespo.profits;
  priceSelect.value = customer.priceLevel;
  priceSelect.dispatchEvent(new CustomEvent('change', {
    detail: {
      profits
    }
  }));
  customerInp.focus();
  Array.from(customDropdwon.children).forEach(span => span.style.backgroundColor = '');
  index = -1;
})

customerInp.addEventListener('input', function () {
  fetchAndSearchCusts();
  Array.from(customDropdwon.children).forEach(span => span.style.backgroundColor = '');
  index = -1;
})

const categoryRemoveIcon = document.querySelector('.categoryRemoveIcon');
async function fetchCategories() {
  const reso = await fetch(`${serverIP}/category`);
  let categories = await reso.json();

  categories = categories.filter(c => c.name !== 'Category');

  categories.forEach(category => {
    const newSpan = document.createElement('span');
    newSpan.className = 'category2-span';
    newSpan.innerHTML = category.name;
    categoryCustomDropdwon.appendChild(newSpan);
    categoryListArray.push(newSpan)
  })
  createFilterCat(categories);
}

fetchCategories();

let categoryIndex = -1;
categoryInp.addEventListener('click', async function (e) {
  categoryInputContainerDiv.style.display = '';
  if (document.querySelector('.category-container')) displayCats();
})

function displayCats() {
  const categoryCcontainer = document.querySelector('.category-container');
  categoryCcontainer.style.display = 'grid';
}

function createFilterCat(cats) {
  const catCont = document.createElement('div');
  catCont.className = 'category-container';
  catCont.innerHTML = cats.map(c => {
    return `
      <div class="cat-item" onclick="selectCategory('${c.name}')">
        <div class="cat-name">${c.name}</div>
        <img src="${c.img_url || ''}" class="cat-img" onerror="this.style.display = 'none'">
      </div>
    `;
  }).join('');
  document.body.appendChild(catCont);
}

function selectCategory(categoryName) {
  document.querySelector('.category-container').style.display = 'none';
  clickSpan(categoryName, '', categoryInp, categoryInputContainerDiv, categoryRemoveIcon, 'category');
}

categoryInp.addEventListener('input', () => {
  Array.from(categoryCustomDropdwon.children).forEach(span => span.style.backgroundColor = '');
  index = -1;
})

categoryInp.addEventListener('keydown', (e) => { heilightArrow(e, categoryCustomDropdwon, 'category') });

categoryRemoveIcon.addEventListener('click', function () {
  this.style.display = 'none';
  categoryInp.value = '';
  fetchAndSearchCusts();
  categoryInp.focus();
  Array.from(categoryCustomDropdwon.children).forEach(span => span.style.backgroundColor = '');
  index = -1;
  fetchItems();
})

categoryInp.addEventListener('input', function () {
  fetchAndSearchCusts();
})

const deliveryRemoveIcon = document.querySelector('.deliveryRemoveIcon');
function fetchDeliveries(deliveries) {
  deliveries.forEach((delivery, index) => {
    if (delivery.name === 'Delivery Name') return;
    if (index === 0) deliveryInp.placeholder = `No delivery`;
    const newSpan = document.createElement('span');
    newSpan.className = 'customer-span';
    newSpan.innerHTML = delivery.name;
    newSpan.setAttribute('data-id', delivery.id);
    deliveryCustomDropdwon.appendChild(newSpan);
    deliveryListArray.push(newSpan);

    newSpan.addEventListener('click', (e) => {
      const deliveryName = e.target.innerHTML;
      const attribute = e.target.getAttribute('data-id');
      clickSpan(deliveryName, attribute, deliveryInp, deliveryInputContainerDiv, deliveryRemoveIcon, 'delivery');
    })
  })
  isDeliveriesFetched = true;
}

let deliveryIndex = -1;
let isDeliveriesFetched;
deliveryInp.addEventListener('click', async function (e) {
  deliveryInputContainerDiv.style.display = '';
  if (isDeliveriesFetched) return;
  const resp = await fetch(`${serverIP}/deliveries`);
  const getResp = await resp.json();
  const deliveries = getResp.deliveries;
  fetchDeliveries(deliveries);
})

deliveryInp.addEventListener('keydown', (e) => { heilightArrow(e, deliveryCustomDropdwon, 'delivery') });

deliveryRemoveIcon.addEventListener('click', async function () {
  this.style.display = 'none';
  deliveryInp.value = '';
  fetchAndSearchCusts();
  deliveryInp.setAttribute('data-id', 1);
  deliveryInp.focus();
  Array.from(deliveryCustomDropdwon.children).forEach(span => span.style.backgroundColor = '');
  deliveryIndex = -1;
})

deliveryInp.addEventListener('input', function () {
  fetchAndSearchCusts();
  Array.from(deliveryCustomDropdwon.children).forEach(span => span.style.backgroundColor = '');
  deliveryIndex = -1;
})

function fetchWorkers(workers) {
  workers.forEach((worker, index) => {
    const newSpan = document.createElement('span');
    newSpan.className = 'worker-span';
    newSpan.innerHTML = worker.name;
    newSpan.style.padding = '0.4vw';
    newSpan.setAttribute('data-id', worker.id);
    workerNamesDiv.appendChild(newSpan);
    const savedWorkerId = localStorage.getItem('workerName');
    if (savedWorkerId && (Number(newSpan.getAttribute('data-id')) === Number(savedWorkerId))) {
      newSpan.style.backgroundColor = 'rgb(35, 199, 174)';
      newSpan.style.color = 'rgb(255, 255, 255)';
    }
    newSpan.addEventListener('click', (e) => {
      workerNamesDiv.querySelectorAll('span').forEach(span => span.style.backgroundColor = '');
      newSpan.style.backgroundColor = 'rgb(35, 199, 174)';
      newSpan.style.color = 'rgb(255, 255, 255)';
      localStorage.setItem('workerName', Number(newSpan.getAttribute('data-id')));
    })
  })
  isWorkersFetched = true;
}

function heilightArrow(e, customDropdwon, inputType) {
  const brandArray2 = Array.from(customDropdwon.children);
  if (!brandArray2.length) return; // Exit if no items

  // Remove previous highlight
  if (index >= 0) brandArray2[index].style.backgroundColor = '';

  if (e.key === 'ArrowDown') {
    index = Math.min(index + 1, brandArray2.length - 1); // Ensure it doesn't go beyond the last item
  } else if (e.key === 'ArrowUp') {
    index = Math.max(index - 1, -1); // Ensure it doesn't go below -1
  } else if (e.key === 'Enter') {
    const customerName = brandArray2[index].innerHTML;
    const attribute = brandArray2[index].getAttribute('data-id');
    if (inputType === 'customer') {
      clickSpan(customerName, attribute, customerInp, inputContainerDiv, removeIcon, 'customer');
    } else if (inputType === 'category') {
      clickSpan(customerName, '', categoryInp, categoryInputContainerDiv, categoryRemoveIcon, 'category');
    } else if (inputType === 'delivery') {
      clickSpan(customerName, attribute, deliveryInp, deliveryInputContainerDiv, deliveryRemoveIcon, 'delivery');
    }
  }
  // Apply new highlight
  if (index >= 0) {
    brandArray2[index].style.backgroundColor = 'grey';

    // Check if the selected option is out of view and scroll to it
    const option = brandArray2[index];
    const dropdown = customDropdwon; // Dropdown container

    // Check if the selected option is out of the visible area
    if (option.offsetTop + option.offsetHeight > dropdown.scrollTop + dropdown.clientHeight) {
      dropdown.scrollTop = option.offsetTop + option.offsetHeight - dropdown.clientHeight; // Scroll down
    } else if (option.offsetTop < dropdown.scrollTop) {
      dropdown.scrollTop = option.offsetTop; // Scroll up
    }
  }
};

async function clickSpan(customerName, attribute, customerInp, inputContainerDiv, removeIcon, inputType) {
  customerInp.value = customerName;
  inputContainerDiv.style.display = 'none';
  removeIcon.style.display = '';
  customerInp.style.backgroundColor = '';
  customerInp.setAttribute('data-id', attribute);
  if (inputType === 'customer') {
    const response = await fetch(`${serverIP}/customersGetProfits/${attribute}`);
    const getRespo = await response.json();
    const customer = getRespo.customer;
    const profits = getRespo.profits;
    if (inputType === 'customer') {
      priceSelect.value = customer.priceLevel;
      priceSelect.dispatchEvent(new CustomEvent('change', {
        detail: {
          profits
        }
      }));
    }
  }
  else if (inputType === 'category' || inputType === 'delivery') {
    isCategoryDropdown = true;
    fetchItems();
  }
}

searchItemInp.addEventListener('input', function (e) {
  isCategoryDropdown = true;
  fetchItems();
  clearInpIcon.style.display = 'block';
  if (searchItemInp.value.trim() === '') clearInpIcon.style.display = 'none';
});

searchItemInp.addEventListener('keydown', async function (e) {
  if (e.key === '=') {
    await fetchItems();
    setTimeout(() => {
      indicateUniversalModels();
    }, 50);
  } else if (e.key === 'Enter') {
    searchByModel();
  }
})

async function searchByModel() {
  byModel = !byModel;
  await fetchItems();
  if (byModel) searchItemInp.classList.add('by-model')
  else searchItemInp.classList.remove('by-model')
}

clearInpIcon.addEventListener('click', function () {
  searchItemInp.value = '';
  fetchItems();
  this.style.display = 'none';
  searchItemInp.focus();
  discriptionModels.innerHTML = '';
  isCategoryDropdown = true;
})

// Price select change
priceSelect.addEventListener('change', async function (e) {
  let profits = e.detail?.profits;
  const isCategoryDropdown = e.detail?.isCategoryDropdown;
  if (!profits) {
    const response = await fetch(`${serverIP}/getProfits`);
    const getRes = await response.json();
    profits = getRes.profits;
  }
  const prLev = this.value;
  const [prOne0, prTwo, prThree, prFive, prSix, prSev] = [
    prLev === 'Price One', prLev === 'Price Two', prLev === 'Price Three', prLev === 'Price Five', prLev === 'Price Six', prLev === 'Price Seven']
  const squareContainer = document.querySelector('.square-item-container-div');
  for (const squareDiv of Array.from(squareContainer.children)) {
    const itemId = Number(squareDiv.querySelector('.id-span').innerHTML);
    const itemPriceElement = squareDiv.querySelector('.price-one-span');
    const targetTableItem = itemList.find(item => item.id === itemId);
    const priceOne0Val = Number(targetTableItem.priceOne0);
    const priceTwoVal = Number(targetTableItem.priceTwo);
    const priceThreeVal = Number(targetTableItem.priceThree);
    const priceFiveVal = Number(targetTableItem.priceFive);
    const priceSixVal = Number(targetTableItem.priceSix);
    const priceSevVal = Number(targetTableItem.priceSevin);
    const buyPrice = Number(targetTableItem.buyPrice);
    const realPrice = Number(targetTableItem.priceOne);
    let finalPrice = indicateProfit(buyPrice, realPrice, prLev, profits, targetTableItem);
    finalPrice =
      prOne0 ? priceOne0Val === 0 ? finalPrice : priceOne0Val :
        prTwo ? priceTwoVal === 0 ? finalPrice : priceTwoVal :
          prThree ? priceThreeVal === 0 ? finalPrice : priceThreeVal :
            prFive ? priceFiveVal === 0 ? finalPrice : priceFiveVal :
              prSix ? priceSixVal === 0 ? finalPrice : priceSixVal :
                prSev ? priceSevVal === 0 ? finalPrice : priceSevVal :
                  '';
    itemPriceElement.innerHTML = (prLev !== 'Price Four' ? finalPrice : realPrice) + ' IQD';
  }
  if (isCategoryDropdown) return;
  for (const row of Array.from(tableTbody.children)) {
    const itemId = Number(row.querySelector('.id-td .id-span').innerHTML);
    const itemPriceTd = row.querySelector('.price-td');
    const itemTotalPriceTd = row.querySelector('.total-td');
    const itemQnt = row.querySelector('.quantity-td').innerHTML;
    const targetTableItem = itemList.find(item => item.id === itemId);
    const priceOne0Val = Number(targetTableItem.priceOne0);
    const priceTwoVal = Number(targetTableItem.priceTwo);
    const priceThreeVal = Number(targetTableItem.priceThree);
    const priceFiveVal = Number(targetTableItem.priceFive);
    const priceSixVal = Number(targetTableItem.priceSix);
    const priceSevVal = Number(targetTableItem.priceSevin);
    const buyPrice = Number(targetTableItem.buyPrice);
    const realPrice = Number(targetTableItem.priceOne);
    let finalPrice = indicateProfit(buyPrice, realPrice, prLev, profits, targetTableItem);
    finalPrice =
      prOne0 ? priceOne0Val === 0 ? finalPrice : priceOne0Val :
        prTwo ? priceTwoVal === 0 ? finalPrice : priceTwoVal :
          prThree ? priceThreeVal === 0 ? finalPrice : priceThreeVal :
            prFive ? priceFiveVal === 0 ? finalPrice : priceFiveVal :
              prSix ? priceSixVal === 0 ? finalPrice : priceSixVal :
                prSev ? priceSevVal === 0 ? finalPrice : priceSevVal :
                  '';
    itemPriceTd.innerHTML = (prLev !== 'Price Four' ? finalPrice : realPrice) + ' IQD';
    itemTotalPriceTd.innerHTML = Number(itemPriceTd.innerHTML.split(' ')[0]) * Number(itemQnt);
  }
  updateTotal();
})

function getLatestDate() {
  const currentDate = new Date();
  const day = currentDate.getDate();
  const month = currentDate.getMonth() + 1; // Months are zero-based
  const year = currentDate.getFullYear();
  const formattedDate = `${day}/${month}/${year}`;
  return formattedDate;
}

function getLatestTime() {
  const kurdish = languageSelect.value === 'Kurdish';
  const arabic = languageSelect.value === 'Arabic';
  const currentDate = new Date();
  const options = {
    weekday: 'long', // Full day name (e.g., "Saturday")
    hour: 'numeric', // Hour in 12-hour format
    minute: 'numeric', // Minutes
    hour12: true // Use AM/PM format
  };
  let formattedTime = currentDate.toLocaleTimeString('en-US', options);
  const day = formattedTime.split(' ')[0];
  let tanslatedDay;
  if (kurdish) {
    day === 'Saturday' ? tanslatedDay = 'شە ممە' :
      day === 'Sunday' ? tanslatedDay = 'یەک شەممە' :
        day === 'Monday' ? tanslatedDay = 'دوو شە ممە' :
          day === 'Tuesday' ? tanslatedDay = 'سێ شەممە' :
            day === 'Wednesday' ? tanslatedDay = 'چوار شەممە' :
              day === 'Thursday' ? tanslatedDay = 'پینج شە ممە' :
                day === 'Friday' ? tanslatedDay = 'هە ینی' :
                  '';
    formattedTime = `${formattedTime.split(' ')[1]} ${formattedTime.split(' ')[2]} ${tanslatedDay} `
  } else if (arabic) {
    day === 'Saturday' ? tanslatedDay = 'السبت  ' :
      day === 'Sunday' ? tanslatedDay = 'الأحد' :
        day === 'Monday' ? tanslatedDay = 'الاثنين' :
          day === 'Tuesday' ? tanslatedDay = 'الثلاثاء' :
            day === 'Wednesday' ? tanslatedDay = 'الأربعاء' :
              day === 'Thursday' ? tanslatedDay = 'الخميس' :
                day === 'Friday' ? tanslatedDay = 'الجمعة' :
                  '';
    formattedTime = `${formattedTime.split(' ')[1]} ${formattedTime.split(' ')[2]} ${tanslatedDay} `
  }
  return formattedTime;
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

loanCheckbox.addEventListener('click', async function () {
  inputContainerDiv.style.display = loanCheckbox.checked ? '' : 'none';
  customerInp.focus();
  payButt.innerHTML = payButt.innerHTML === 'Pay' ? 'Loan' : 'Pay';
  if (payButt.innerHTML === 'Loan') {
    payButt.style.color = 'rgb(139, 3, 3)';
    payButt.style.backgroundColor = 'rgb(222, 220, 223)';
    payButt.addEventListener('mouseenter', function () {
      if (this.innerHTML === 'Loan') this.style.backgroundColor = 'rgb(137, 137, 137)'
    })
    payButt.addEventListener('mouseleave', function () {
      if (this.innerHTML === 'Loan') this.style.backgroundColor = 'rgb(222, 220, 223)';
    })
  } else {
    payButt.style.color = '';
    payButt.style.backgroundColor = '';
  }
  if (isCustomersFetched) return;
  const resp = await fetch(`${serverIP}/customers-Loans-pos`);
  const getResp = await resp.json();
  fetchCustomers(getResp.customers, getResp.loans);
})

document.body.addEventListener('keydown', function (e) {
  if (e.key === 'F1' || e.key === 'F2' || e.key === 'F3' || e.key === 'F4' || e.key === 'F5' || e.key === 'F6' ||
    e.key === 'F7' || e.key === 'F8' || e.key === 'F9' || e.key === 'F10'
  ) {
    e.preventDefault();
    if (e.key === 'F1') payButt.click();
    else if (e.key === 'F2') document.querySelectorAll('.quantity-td')[0]?.click();
    else if (e.key === 'F3') document.querySelectorAll('.price-td')[0]?.click();
    else if (e.key === 'F4') loanCheckbox.click();
    else if (e.key === 'F6') noteInp.focus();
  }
})

function indicateProfit(buyPrice, realPrice, prLev, profits, i) {
  const [prOne0, prTwo, prThree, prFive, prSix, prSev] = [
    prLev === 'Price One', prLev === 'Price Two', prLev === 'Price Three',
    prLev === 'Price Five', prLev === 'Price Six', prLev === 'Price Seven'
  ];
  if (prOne0) if (Number(i.priceOne0) !== 0) return Number(i.priceOne0);
  if (prTwo) if (Number(i.priceTwo) !== 0) return Number(i.priceTwo);
  if (prThree) if (Number(i.priceThree) !== 0) return Number(i.priceThree);
  if (prFive) if (Number(i.priceFive) !== 0) return Number(i.priceFive);
  if (prSix) if (Number(i.priceSix) !== 0) return Number(i.priceSix);
  if (prSev) if (Number(i.priceSevin) !== 0) return Number(i.priceSevin);

  if (prLev === 'Price Four') return Number(realPrice);

  const priceProfits = profits.filter(profit => {
    const price = profit.price;
    const start = Number(profit.start);
    const end = Number(profit.end);
    return price === prLev && (realPrice >= start && realPrice <= end);
  });
  const targProfit = Number(priceProfits[0]?.proAmount);
  const price = priceProfits[0]?.price;
  let finalPrice;
  if (price !== 'Price Five') {
    finalPrice = targProfit + buyPrice;
    priceProfits.length === 0 ? finalPrice = 0 : '';
    finalPrice >= realPrice ? finalPrice = realPrice : '';
  } else finalPrice = targProfit + realPrice;
  if (buyPrice === 0) finalPrice = 0;
  return customRound(finalPrice);
}

function customRound(num) {
  const whole = Math.floor(num);
  const decimal = (num - whole) * 100;
  if (decimal < 5) {
    return whole;
  } else if (decimal < 35) {
    return whole + 0.25;
  } else if (decimal < 65) {
    return whole + 0.5;
  } else if (decimal < 85) {
    return whole + 0.75;
  } else {
    return whole + 1;
  }
}

function indicateUniversalModels() {
  const searchVal = searchItemInp.value.trim();
  Array.from(squareContainer.children).forEach(squareDiv => {
    const discription = squareDiv.querySelector('.discription-span').innerHTML.toLowerCase();
    if (discription.includes(searchVal.toLowerCase())) {
      squareDiv.style.color = 'rgb(223, 229, 29)';
    }
  })
}

function addDiscription(items) {
  const similiarNames = [];
  discriptionModels.innerHTML = '';
  similiarNames.length = 0;
  const searchVal = searchItemInp.value.trim();
  const splittedVal = searchVal.split(' ');
  const filteredItem = items.filter(item => {
    const combinedText = (item.brand_name + item.model_name + item.category_name + item.quality_name + (item.SKU || '') + (item.boxId || '') + (item.discription || '')).toLowerCase();
    const itemMatch = splittedVal.every(term => combinedText.includes(term.toLowerCase()));
    return itemMatch && !(item.disable === 'checked') && !(item.discription === null || item.discription === '');
  })
  discriptionModels.value = filteredItem[0]?.discription;
  filteredItem.forEach(item => {
    if (similiarNames.includes(item.discription)) return;
    const newOption = document.createElement('option');
    newOption.text = `[${item.category_name}] ${item.brand_name} ${item?.discription}`;
    if (newOption.text.length > 200) newOption.style.fontSize = '0.6vw'
    discriptionModels.appendChild(newOption);
    similiarNames.push(item.discription);
  })
}

const searchItem = document.querySelector('.invoice-table-search-inp');
const existingItemSpan = document.querySelector('.existing-item-span');
searchItem.addEventListener('input', function () {
  searchTable()
})

function searchTable() {
  const table = document.querySelector('.invoice-table-container');
  const searchVal = (searchItem.value.trim()).toLowerCase();
  const splittedVal = searchVal.split(' ');
  const items = Array.from(table.querySelector('.pos-invoice-table').querySelector('.table-tbody').children);
  items.forEach(row => { row.querySelector('.name-td').querySelector('.item-name-span').style.color = '' });
  const filteredArray = items.filter(itemRow => {
    const itemDetail = (itemRow.querySelector('.name-td').querySelector('.item-name-span').innerHTML + itemRow.querySelector('.name-td').querySelector('.item-inf-span').innerHTML).toLowerCase();
    return splittedVal.every(term => itemDetail.includes(term.toLowerCase()));
  })
  let total = 0;
  if (filteredArray.length === 0) existingItemSpan.innerHTML = 0;
  filteredArray.forEach((row, index) => {
    if (searchVal === '') {
      existingItemSpan.innerHTML = 0;
      return;
    };
    const itemNameSpan = row.querySelector('.name-td').querySelector('.item-name-span');
    itemNameSpan.style.color = 'Yellow';
    total += 1;
    existingItemSpan.innerHTML = total;
    // Scroll to the first matching item
    if (index === 0) {
      itemNameSpan.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  })
}

languageSelect.addEventListener('change', function () {
  const langauseSelectVal = this.value;
  localStorage.setItem('langauseSelectVal', langauseSelectVal);
})

languageSelect.value = localStorage.getItem('langauseSelectVal') || 'Kurdish';

function setWorker() {
  let workerId;
  (workerNamesDiv.querySelectorAll('span')).forEach(span => {
    if (span.style.backgroundColor === 'rgb(35, 199, 174)') {
      workerId = span.getAttribute('data-id');
    };
  });
  return workerId;
}

document.querySelector('.newTab-link').addEventListener('click', function () {
  window.open('pos.html', '_blank');
})

const lineStateDiv = document.querySelector('.lineState-div');
lineStateDiv.innerHTML = (serverIP === 'https://pos.biggroups.org' || serverIP === '') ? 'Online' : 'Offline';
if (lineStateDiv.innerHTML === 'Offline') lineStateDiv.style.color = 'orange';
else { lineStateDiv.style.color = 'rgb(22, 156, 82)' }

getComName();

totalQuantitySpan.onclick = async () => {
  const proRes = prompt('Enter Pass:');

  const isPassCorr = await passApi(proRes);
  if (!isPassCorr) return;
  totalProfitSpan.style.display = 'block';
}
socket.on("broadcastFromA", async (data) => {
  try {
    setTimeout(async () => {
      await fetchOrders();
    }, 2000);
    console.log("User B got:", data.msg);
  } catch (error) {
    console.error("Error in User B:", error);
  }
});

const bellContainer = document.querySelector('.bell-container');
const ordersDropdown = document.querySelector('.orders-dropdown');
const ordersList = document.querySelector('.orders-list');
const notificNum = document.querySelector('.notific-num');

bellContainer.onclick = async (e) => {
  if (ordersDropdown.contains(e.target)) return;

  ordersDropdown.classList.toggle('show');
  if (ordersDropdown.classList.contains('show')) {
    await fetchOrders();
  }
};

document.addEventListener('click', (e) => {
  if (!bellContainer.contains(e.target)) {
    ordersDropdown.classList.remove('show');
  }

  removeOrderShow();
});

async function fetchOrders() {
  try {
    ordersList.innerHTML = '<div class="no-orders"><i class="fas fa-spinner fa-spin"></i> Loading...</div>';

    const res = await fetch(`${serverIP}/get-cust-orders-one-month`);
    const data = await res.json();
    const { orders } = data;

    const notCheckedOrders = orders.reduce((sum, or) => sum + (or.is_checked ? 0 : 1), 0);
    notificNum.textContent = notCheckedOrders;
    notificNum.style.display = notCheckedOrders > 0 ? notificNum.classList.add('show') : notificNum.classList.remove('show');

    ordersList.innerHTML = orders.map(order => {
      const borderLeftCo = order.is_checked ? `style="border-left: 5px solid #df2525ff;"` : '';
      const tot = order.items.reduce((sum, i) => sum + (i.qnt * i.price), 0);
      return `
        <div
          class="order-card"
          ${borderLeftCo}
          data-order-id="${order.id}"
          data-checked="${order.is_checked}"
          cust_id="${order.cust_id}"
          cust_name="${order.cust_name}"
          onmouseenter="showOrderItems(${order.id})"
          onmouseleave="removeOrderShow()"
        >
          <div class="cust-name">
            <i class="fas fa-user"></i>
            ${order.cust_name}
          </div>
          <div class="order-info">
            <span class="order-time">
              <i class="fas fa-clock"></i>
              ${formatOrderTime(order.time)}
            </span>
            <span class="order-total">${tot.toLocaleString()} IQD</span>
          </div>
        </div>
      `;
    }).join('');

    ordersList.querySelectorAll('.order-card').forEach(card => {
      card.onclick = (e) => {
        const orderId = card.dataset.orderId;
        handleOrderClick(orderId, e);
        removeOrderShow();
      };
    });

  } catch (error) {
    console.error('Error fetching orders:', error);
    ordersList.innerHTML = '<div class="no-orders">❌ Failed to load orders</div>';
  }
}

function removeOrderShow() {
  const existingTableWrap = document.querySelector('.table-wrap');
  if (existingTableWrap) existingTableWrap.remove();
}

async function showOrderItems(id) {
  removeOrderShow();

  const res = await fetch(`${serverIP}/get-order-check-too/${id}?justShow=true`);
  const data = await res.json();
  const { order } = data;

  const tableWrap = document.createElement('div');
  tableWrap.className = 'table-wrap';

  tableWrap.innerHTML = `
    <table>
      <tbody>
        ${order.items.map(i => {
    return `
            <tr>
              <td>${i.fName}</td>
              <td>${i.qnt}</td>
              <td>${i.price}</td>
            </tr>
          `;
  }).join('')}
      </tbody>
    </table
  `;
  document.body.appendChild(tableWrap);
}

fetchOrders();

function formatOrderTime(time) {
  if (!time) return '';
  const date = new Date(time);
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;

  let myDate = time.split(',')[0];
  const today = new Date().toISOString().split('T')[0];
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  today === myDate ? myDate = 'Today' : yesterday === myDate ? myDate = 'Yesterday' : '';

  return `${hour12}:${minutes} ${ampm}, ${myDate}`;
}

async function handleOrderClick(id, e) {
  const res = await fetch(`${serverIP}/get-order-check-too/${id}`);
  const data = await res.json();
  const { order } = data;
  tableTbody.innerHTML = '';
  currentInvoiceArrey.length = 0;
  order.items.forEach(i => {
    i.price = indicateProfit(Number(i.buyPrice), Number(i.priceOne), order.priceLevel, profits, i);
    const newTr = document.createElement('tr');
    newTr.className = 'newRow-tr';
    newTr.title = `Qnt: ${i.currQnt}`;

    newTr.innerHTML = `
      <td class="id-td">
        <span class="id-span">${i.id}</span>
      </td>
      <td class="box-id-td">${i.boxId}</td>
      <td class="name-td" onclick="showPrice(event, 'row')">
        <span class="item-name-span">${i.fName}</span>
        <span class="item-inf-span">${i.boxId} ${i.sku}</span>
      </td>
      <td class="quantity-td">${i.qnt}</td>
      <td class="price-td">${Number(i.price)} IQD</td>
      <td class="target-inv-td"></td>
      <td class="total-td">${Number(i.qnt * i.price)}</td>
      <td class="delete-td">
      <i class="fas fa-trash delete-row-icon"></i>
      </td>
    `;
    tableTbody.appendChild(newTr);
    currentInvoiceArrey.push(newTr);
    itemList.push(i);

    if (i.currQnt < i.qnt) newTr.classList.add('insif');

    if (i.orderedItem) {
      newTr.classList.add('universal');
      newTr.title = `${i.orderedItem}, Qnt: ${i.currQnt}`;
    }
  });
  renderInvoiceTable();
  ordersDropdown.classList.remove('show');
  const orderCard = e.target.closest('.order-card');
  const is_checked = orderCard.getAttribute('data-checked') === '1';
  if (!is_checked) notificNum.textContent = Number(notificNum.textContent) - 1;
  if (notificNum.textContent === '0') notificNum.style.display = 'none';
  const custId = orderCard.getAttribute('cust_id');
  const custName = orderCard.getAttribute('cust_name');
  customerInp.setAttribute('data-id', custId);
  customerInp.value = custName;
  removeIcon.style.display = '';
  priceSelect.value = order.priceLevel;
  fetchItems();
}