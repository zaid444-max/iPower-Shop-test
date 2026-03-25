const logContainer = document.getElementById("logContainer");
const dateInp = document.getElementById("dateRange");
let needProf = false;
const repoType = document.getElementById('repoType');
let actionFilt;
let isRepFilterAddedOnce;
const search = document.querySelector('.search-inp');
let allCards = [];

function restoreValues() {
  const saved = sessionStorage.getItem('report-inv-filters');
  const filters = JSON.parse(saved);
  if (saved) {
    actionFilt = filters.actionFilt;
    search = filters.search
  }
}
restoreValues();

window.addEventListener('load', function() {
  const navigation = performance.getEntriesByType("navigation")[0];
  if (navigation.type === "back_forward") {
    sessionStorage.removeItem('report-inv-filters');
  }
});

if (performance.getEntriesByType("navigation")[0].type === "reload") {
  sessionStorage.removeItem('report-inv-filters');
}

function handleSearch() {
  const val = search.value.trim().toLowerCase();
  allCards.forEach(c => {
    const logMess = c.querySelector('.log-message');
    c.style.display = !(logMess.innerHTML.toLowerCase()).includes(val) ? 'none' : '';
  })
}

search.oninput = () => {
  handleSearch();
}

function pickIcon(r) {
  let icon = '🛒'; // default
  let color = '';
  if (r.action.includes('Invoice')) {
    icon = '<i class="fas fa-shopping-cart"></i>';
    color = r.action === 'Invoice Canceled' ? '#894141' : color = 'rgba(52, 99, 105, 1)';
  } else if (r.action.includes('Loan')) {
    icon = '<i class="fas fa-hand-holding-usd"></i>';
   color = r.is_my_loan ? 'rgba(132, 39, 39, 0.671)' : '#7677e193';
    
  } else if (r.action.includes('Stock')) {
    icon = '<i class="fas fa-truck"></i>';
    color = '#113ca2cf';
  } else if (r.action.includes('Expense')) {
    icon = '<i class="fa-solid fa-receipt"></i>';
    color = 'rgba(160, 154, 83, 0.5)';
  }
  return { icon, color };
}

repoType.onchange = () => {
  actionFilt = repoType.value;
  displayReports();
}

async function fetchRecords() {
  const res = await fetch(`${serverIP}/fetch-reports?date=${dateInp.value}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      needProf,
      actionFilt    }) 
  });
  const data = await res.json();
  const { reports, submInvTot, cancInvTot, totBuyPr, totRealBuyPr, drwAm, loanTot, pendStockTot, profit } = data;
  return { reports, submInvTot, cancInvTot, totBuyPr, totRealBuyPr, drwAm, loanTot, pendStockTot, profit };
}

let latestFetchId = 0;
async function displayReports(reports) {
  const thisFetchId = ++latestFetchId;
  let fetch;
  if (!reports) {
    fetch = await fetchRecords();
    reports = fetch.reports;
  }
  const { submInvTot, cancInvTot, totBuyPr, totRealBuyPr, drwAm, loanTot, pendStockTot, profit } = fetch;
  !isRepFilterAddedOnce ? handleTypeReportFilter(reports) : '';
  isRepFilterAddedOnce = true;

  if (thisFetchId !== latestFetchId) return;
  logContainer.innerHTML = '';
  allCards.length = 0;
  reports.forEach(r => {
    if (r.worId === 1) r.worName = '';
    if (r.delId === 1 || !r.delId) r.delName = '';
    const pick = pickIcon(r);

    addAction(reports, r, pick.icon, r.action, r.note, r.date, r.worName, r.subId, r.cusName, Number(r.amount), r.delName, pick.color);
  });
  handleSearch();
  updateTotals(submInvTot, cancInvTot, totBuyPr, totRealBuyPr, drwAm, loanTot, pendStockTot, profit);
}

displayReports();

function handleTypeReportFilter(reports) {
  const excRepetead = [...new Map(reports.map(obj => [obj.action, obj])).values()].map(r => r.action);
  repoType.innerHTML = `
    <option value="" selected>Pick a report</option>
    ${excRepetead.map(ac => `<option value="${ac}">${ac}</option>`).join('')}
  `;
}
 
function toLocStr(num) {
  return Number(num).toLocaleString()
}

function enterPage(id, action) {
  return
  if (action.includes('Invoice')) {
    const filters = {
      actionFilt, search: search.value.trim()
    };
    sessionStorage.setItem('report-inv-filters', JSON.stringify(filters));

    localStorage.setItem('targettedInvoiceId', id);
    window.location.href = '../invoice/invoiceedit.html';
  }
}

let StPosInvIds;
function addAction(reports, r, icon, action, message, date, worName, subId, cusName, amount, delName, icCol) {  
  const card = document.createElement("div");
  card.className = "log-card";
  card.setAttribute('data-type', action);

  let isStDateEqual;
  if (r.stoDate) {
    isStDateEqual = r.date.split(',')[0] === r.stoDate?.split(',')[0];
  } else isStDateEqual = true;

  let isExpDateEqual;
  if (r.expDate) {
    isExpDateEqual = r.date.split(',')[0] === r.expDate?.split(',')[0];
  } else isExpDateEqual = true;

  let deletedSubjTimCreated;

  const isMyLoan = r.is_my_loan === 1 ? ' ON IPOWER' : '';

  // log-title
  if (action === 'Invoice Paid') {
    if (delName !== '') cusName += `, deliveried by ${delName}`;
    const isLoan = r.extra === 'Loan' ? ' (Loan)' : '';
    message = `
      Invoice${isLoan} with id (${r.rel_inv_num || subId}) was paid to ${cusName}
    `;
    card.onclick = () => enterPage(subId, action);
  } else if (action === 'Invoice Submitted') {
    if (delName !== '') cusName += `, deliveried by ${delName}`;
    const isLoan = r.extra === 'Loan' ? ' (Loan)' : '';
    message = `
      Invoice${isLoan} with id (${r.rel_inv_num || subId}) was submitted to ${cusName}
    `;
    card.onclick = () => enterPage(subId, action);
  } else if (action === 'Invoice Canceled') {
    amount = -amount;
    const isLoan = r.extra === 'LoanExists' ? ' (Loan)' : '';
    if (delName !== '') cusName += `, deliveried by ${delName}`;
    message = `
      Invoice${isLoan} with id (${r.rel_inv_num || subId}) was canceled that was paid to ${cusName}
    `;
    card.onclick = () => enterPage(subId, action);
  } else if (action === 'Invoice Deleted') {
    message = `
      Invoice with id (${subId}) was deleted that was ${r.note}, time created ${r.extra}
    `;
  } else if (action === 'Stock Submitted') {
    const spltNote = r.note.split(',');
    const isJard = spltNote[4] === 'Jard';
    message = `
      Stock submitted with id (${subId}) that was ${spltNote[0]}, the amount was ${toLocStr(spltNote[1])}
    `;
    if (isJard) message = `
      Stock submitted with id (${subId}) that was for Jard, the amount was ${toLocStr(spltNote[0])}
    `;
    if (r.extra === 'ChangedBuyPr') message += ', and buy price was changed';
    card.onclick = () => enterPage(subId, action);
  } else if (action === 'Stock Deleted') {
    amount = -amount;
    const splitNot = r.note.split(',');
    const jardTrue = splitNot[1] === 'Jard' ? true : false;
    message = `
      Stock deleted with id (${subId}) that was ${splitNot[0]}${jardTrue ? ' for Jard': ''}, time created ${r.extra}
    `;
    deletedSubjTimCreated = r.extra.split(',')[0] === r.date.split(',')[0] ? true : false;
    card.onclick = () => enterPage(subId, action);
  } else if (action === 'New Stock Saved') {
    message = `
      New stock saved with id (${subId}), the amount was ${toLocStr(r.note)}
    `;
    if (r.extra === 'ChangedBuyPr') message += ', and buy price was changed';
    card.onclick = () => enterPage(subId, action);
  } else if (action === 'Stock Canceled') {
    const jard = r.note === 'Jard';
    message = `
      Stock canceled with id (${subId})${jard ? ' that was for Jard' : ''}
    `;
  } else if (action === 'Stock Submitted Again') {
    const spltNote = r.note.split(',');
    const isJard = spltNote[4] === 'Jard';
    message = `
      Stock submitted again after it was canceled with id (${subId}), the amount was  from ${toLocStr(spltNote[1])} to ${toLocStr(spltNote[0])}
    `;
    if (isJard) {
      message = `
      Stock submitted with id (${subId}) that was for Jard, the amount was from ${toLocStr(spltNote[1])} to ${toLocStr(spltNote[0])}
    `;
    } 
    amount = spltNote[0] - spltNote[1];
    if (r.extra === 'ChangedBuyPr') message += ', and buy price was changed';
  } else if (action === 'Saved Stock Updated') {
    message = `
      Stock updated with id (${subId}), the amount was ${toLocStr(r.note)}
    `;
    if (r.extra === 'ChangedBuyPr') message += ', and buy price was changed';
  } else if (action === 'Brand Added') {
    message = `
      A new brand with id (${subId}) was added
    `;
  } else if (action === 'Brand Deleted') {
    message = `
      Brand with id (${subId}) was deleted
    `;
  } else if (action === 'Brand Updated') {
    const splitExtr = r.extra.split(',');
    message = `
      Brand with id (${subId}) was updated from (${splitExtr[0]}) to (${splitExtr[1]})
    `;
  } else if (action === 'Loan Added') {
    message = `
      A new loan added with id (${subId}) to ${cusName}
    `;
  } else if (action === 'Loan Amount Updated') {
    const exSPl = r.extra.split(',');
    message = `
      Amount updated with id (${subId}) from (${exSPl[0]}) to (${exSPl[1]}) for ${cusName}${isMyLoan}
    `;
  } else if (action === 'Loan Note Updated') {
    const exSPl = r.extra.split(',');
    message = `
      Note updated with id (${subId}) from (${exSPl[0]}) to (${exSPl[1]}) for ${cusName}
    `;
  } else if (action === 'Loan Deleted') {
    amount = -amount;
    message = `
      Loan deleted with id (${subId}) from ${cusName}, time created ${r.note}
    `;
  } else if (action === 'All Loans Deleted') {
    amount = -amount;
    message = `
      All loans deleted from ${cusName}
    `;
  } else if (action === 'All Loans Paid') {
    message = `
      All loans Paid from ${cusName}${isMyLoan}
    `;
  } else if (action === 'Selected Loans Deleted') {
    amount = -amount;
    message = `
      Selected loans deleted from ${cusName}
    `;
  } else if (action === 'Loan Paid') {
    amount = -amount;
    message = `
      Loan paid with id (${subId}) to ${cusName}, the amount was ${toLocStr(amount)}${isMyLoan}
    `;
  } else if (action === 'Loan Paid Canceled') {
    message = `
      Loan paid canceled with id (${subId}) to ${cusName}, the amount was ${toLocStr(amount)}${isMyLoan}
    `;
  } else if (action === 'New Expense Added') {
    message = `
      New expense added with id (${subId})
    `;
  } else if (action === 'Expense Deleted') {
    message = `
      Expense deleted with id (${subId})
    `;
  } else if (action === 'Expense Amount Updated') {
    const extSpl = r.extra.split(',');
    if (!isExpDateEqual) amount = Number(extSpl[1]) - Number(extSpl[0]);
    message = `
      Amount updated with id (${subId}) from (${extSpl[0]}) to (${extSpl[1]})
    `;
  } else if (action === 'Expense Note Updated') {
    const extSpl = r.extra.split(',');
    message = `
      Note updated with id (${subId}) from (${extSpl[0]}) to (${extSpl[1]})
    `;
  }
  // log-title

  const safeMessage = (message && message.length > 120) ? message.slice(0,117) + '…' : message;
  
  const amouText = `Amount: ${amount.toLocaleString()}`;
  // const amouText = amount !== 0 ? `Amount: ${amount}` : '';

  const subDate = r.invDate || r.loanDate || r.stoDate || r.expDate || '';
  const sbuDateData = subDate !== '' ? 'NotRemoved' : 'Removed';

  const expLoss = action === 'Expense Amount Updated' && r.extra.split(',')[0].includes('-');
  let isCancld = false;
  if (action === 'Invoice Canceled') {
    const isSubmAgainInv = reports.find(i => {
      const spliNum = i.rel_inv_num?.split('-')[0];
      const thisInvSplitNum = r.rel_inv_num ? r.rel_inv_num?.split('-')[0] : String(r.subId);
      return i.action === 'Invoice Submitted' && spliNum === thisInvSplitNum && i.id > r.id
    });
    const cancldAmou = Number(isSubmAgainInv?.amount) - Number(r.amount);
    isSubmAgainInv ? isCancld = cancldAmou : isCancld = true;
  }
  
  const iconBackGr = `style="background: ${icCol};"`;
  card.innerHTML = `
    <div class="log-icon" aria-hidden="true" ${iconBackGr}>${icon}</div>
    <div class="log-details">
      <div class="title-cont">
        <div class="log-title" canceled=${isCancld}>${action}</div>
        <div class="amount" expense-loss=${expLoss}>${amouText}</div>
      </div>
      <div class="log-message" title="${message}">${safeMessage} </div>
      <div class="log-time" time-created="${deletedSubjTimCreated}" data-exists="${sbuDateData}" expense-same-date="${isExpDateEqual}">
        ${subDate} ${worName || ''}
      </div>
    </div>
    <div class="log-meta">
      <div class="time-badge">${date}</div>
    </div>
  `;

  allCards.push(card);

  let isinvDateEqual;
  if (r.invDate) {
    isinvDateEqual = r.date.split(',')[0] === r.invDate?.split(',')[0];
  } else isinvDateEqual = true;
  if (!isinvDateEqual) card.querySelector('.log-time').style.color = 'rgba(199, 164, 164, 1)';

  if (!isStDateEqual) card.querySelector('.log-time').style.color = 'rgba(199, 164, 164, 1)';

  let isLoanDateEqual;
  if (r.loanDate) {
    isLoanDateEqual = r.date.split(',')[0] === r.loanDate?.split(',')[0];
  } else isLoanDateEqual = true;
  if (!isLoanDateEqual) card.querySelector('.log-time').style.color = 'rgba(199, 164, 164, 1)';

  if (!isExpDateEqual) card.querySelector('.log-time').style.color = 'rgba(199, 164, 164, 1)';

  const amountEl = card.querySelector('.amount');
  if (amountEl.innerHTML.includes('-')) {
    amountEl.style.background = 'rgba(185, 16, 16, 0.1)';
    amountEl.style.color = 'rgba(239, 94, 94, 1)';
  }
  logContainer.prepend(card);
}

function updateTotals(submInvTot, cancInvTot, totBuyPr, totRealBuyPr, drwAm, loanTot, pendStockTot, profit) {
  const cards = logContainer.querySelectorAll('.log-card');

  let cashpaidTot = 0
  let loanpaidTot = 0

  let cashCancTot = 0;
  let loanCancTot = 0;

  let paidLoanTot = 0;
  let lentLoanTot = 0;

  let myLoAddTot = 0;
  let myLoRemTot= 0;

  let onWayStock = 0;
  let addedStock = 0;

  let jardStock = 0;

  let expLoss = 0;
  let expProf = 0;

  cards.forEach(card => {
    const action = card.getAttribute('data-type');
    const amountEl = card.querySelector('.amount');
    const amountText = amountEl.textContent;
    const amount = parseFloat(amountText.replace('Amount: ', '').replace(/,/, '')) || 0;
    const subDateData = card.querySelector('.log-time').getAttribute('data-exists');
    const dateExists = subDateData !== 'Removed';
    const timeCreatedEqual = card.querySelector('.log-time').getAttribute('time-created') === 'true';
    const logTitAttr = card.querySelector('.log-title').getAttribute('canceled');
    const invStat = {
      cancldNotSubm: logTitAttr === 'true',
      paidSubmit: logTitAttr === 'false' || !isNaN(logTitAttr)
    }
    
    const logMess = card.querySelector('.log-message');
    const isCash = !logMess.innerHTML.includes('Loan');
    const isJard = logMess.innerHTML.includes('Jard');

    if (!isJard && (action === 'Invoice Paid' || action === 'Invoice Canceled' || action === 'Invoice Submitted')) {
      if (invStat.paidSubmit) isCash ? cashpaidTot += amount : loanpaidTot += amount;
      else if (invStat.cancldNotSubm) {
        isCash ? cashpaidTot += amount : loanpaidTot += amount;
        isCash ? cashCancTot += amount : loanCancTot += amount;
      };
    }

    const isMyLoan = logMess.innerHTML.includes('ON IPOWER');
    if ((action === 'Loan Amount Updated' || action === 'All Loans Paid') && dateExists) {
      if (!isMyLoan) amount < 0 ? paidLoanTot += amount : lentLoanTot += amount
      else amount < 0 ? myLoAddTot += amount : myLoRemTot += amount;
    }
    if ((action === 'Loan Paid' || action === 'Loan Paid Canceled') && dateExists) {
      if (!isMyLoan) paidLoanTot += amount;
    }

    const isStPending = logMess.innerHTML.includes('Pending');
    if (action === 'New Stock Saved' || action === 'Saved Stock Updated') {
      dateExists ? onWayStock += amount : '';
    } else if ((action === 'Stock Submitted' || action === 'Stock Deleted' || action === 'Stock Submitted Again')) {
      if (action === 'Stock Deleted' && isStPending) return;
      if (!isJard) {
        addedStock += amount;
      } else if (isJard) {
        jardStock += amount;
      }
    }

    const isExpDateNotEqual = card.querySelector('.log-time').getAttribute('expense-same-date') === 'false';
    const isLossUpdated = amountEl.getAttribute('expense-loss') === 'true';
    if (action === 'Expense Amount Updated' && dateExists) {
      if (!isExpDateNotEqual) amount > 0 ? expProf += amount : expLoss += amount
      else if (isExpDateNotEqual && !isLossUpdated) expProf += amount;
      else if (isExpDateNotEqual && isLossUpdated) expLoss += amount;
    }
  });

  document.getElementById('paidCash').innerHTML = `Cash: ${cashpaidTot.toLocaleString()}`;
  document.getElementById('paidLoan').innerHTML = `Loan: ${loanpaidTot.toLocaleString()}`;

  document.getElementById('cancCash').innerHTML = `Cash: ${cashCancTot.toLocaleString()}`;
  document.getElementById('cancLoan').innerHTML = `Loan: ${loanCancTot.toLocaleString()}`;
  
  document.getElementById('loanLent').innerHTML = `Lent: ${lentLoanTot.toLocaleString()}`;
  document.getElementById('loanPaid').innerHTML = `Paid: ${paidLoanTot.toLocaleString()}`;
  
  document.getElementById('myLoanAdd').innerHTML = `Received: ${myLoAddTot.toLocaleString()}`;
  document.getElementById('myLoanRem').innerHTML = `Given: ${myLoRemTot.toLocaleString()}`;
  submInvTot -= cancInvTot;
  document.getElementById('POSJard').innerHTML = `POS: -${submInvTot.toLocaleString()}`;
  document.getElementById('StockJard').innerHTML = `Stock: ${jardStock.toLocaleString()}`;

  document.getElementById('onWayStock').textContent = `On Way: ${onWayStock.toLocaleString()}`;
  document.getElementById('addedStock').textContent = `Added Stock: ${addedStock.toLocaleString()}`;

  document.getElementById('loss-expense').textContent = `Loss: ${expLoss.toLocaleString()}`;
  document.getElementById('profit').textContent = `Profit: ${expProf.toLocaleString()}`;

  document.getElementById('tot-buy-pr').textContent = `Buy: ${totBuyPr.toLocaleString()}`;
  document.getElementById('real-tot-buy-pr').textContent = `Real Buy: ${totRealBuyPr.toLocaleString()}`;

  const currDrawer = cashpaidTot + (expProf + expLoss) - (paidLoanTot + lentLoanTot) - myLoRemTot;
  document.getElementById('kept').textContent = `Kept: ${drwAm.toLocaleString()}`;
  document.getElementById('drawer').textContent = `Drawer: ${(currDrawer).toLocaleString()}`;

  document.getElementById('xer').textContent = `Xer: ${profit.toLocaleString()}`;
  document.getElementById('loanFinal').textContent = `Loan: ${loanTot.toLocaleString()}`;
  document.getElementById('storeFinal').textContent = `Store: ${Math.round(totRealBuyPr).toLocaleString()}`;
  document.getElementById('onwayFinal').textContent = `OnWay: ${Math.round(pendStockTot).toLocaleString()}`;

  document.getElementById('paidTotal').textContent = (cashpaidTot + loanpaidTot).toLocaleString();
  document.getElementById('canceledTotal').textContent = (cashCancTot + loanCancTot).toLocaleString();
  document.getElementById('loanTotal').textContent = (paidLoanTot + lentLoanTot).toLocaleString();
  document.getElementById('myLoanTot').textContent = (myLoAddTot + myLoRemTot).toLocaleString();
  document.getElementById('jardDiffTotal').textContent = (jardStock-submInvTot).toLocaleString();
  document.getElementById('addedStockTotal').textContent = addedStock.toLocaleString();
  document.getElementById('expenseDiff').textContent = (expProf + expLoss).toLocaleString();
  document.getElementById('storeDiffTot').textContent = (totRealBuyPr - totBuyPr).toLocaleString();
  document.getElementById('safeTot').textContent = (drwAm + currDrawer).toLocaleString();
  document.getElementById('final').textContent = Math.round(loanTot + totRealBuyPr + pendStockTot).toLocaleString();
}

flatpickr("#dateRange", {
  mode: "range",
  dateFormat: "Y-m-d"
});

let isTwiceDateClicked = 0;
dateInp.onchange = () => {
  isTwiceDateClicked++;
  if (isTwiceDateClicked === 2) {
    isRepFilterAddedOnce = false;
    displayReports();
  }
}

dateInp.onclick = () => {
  isTwiceDateClicked = 0;
}

document.querySelector('.refresh-btn').onclick = () => {
  dateInp.value = '';
  displayReports();
}

let socket;
let reconnectAttempts = 0;
const maxReconnectAttempts = 5;

function initWebSocket() {
  try {
    let wsUrl;
    
    if (serverIP === '') {
      // Railway deployment - use same host and protocol as current page
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${protocol}//${window.location.host}`;
    } else {
      // Local development - use serverIP
      const protocol = serverIP.startsWith('https') ? 'wss:' : 'ws:';
      const host = serverIP.replace(/^https?:\/\//, '');
      wsUrl = `${protocol}//${host}`;
    }
    
    // console.log('Attempting WebSocket connection to:', wsUrl);

    socket = new WebSocket(wsUrl);
    
    socket.onopen = () => {
      // console.log('WebSocket connected - Real-time updates enabled');
      reconnectAttempts = 0;
      
      // Subscribe to reports channel
      socket.send(JSON.stringify({
        type: 'subscribe',
        channel: 'reports'
      }));
    };
    
    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        // console.log('WebSocket message received:', data);
        
        if (data.type === 'report_updated') {
          // console.log('Report updated in real-time:', data.changeType);
          setTimeout(() => {
            displayReports(); // Refresh the reports
          }, 100);
        }
      } catch (error) {
        console.error('Error parsing WebSocket message:', error);
      }
    };
    
    socket.onclose = (event) => {
      console.log('WebSocket disconnected. Code:', event.code, 'Reason:', event.reason);
      
      // Attempt to reconnect
      if (reconnectAttempts < maxReconnectAttempts) {
        reconnectAttempts++;
        console.log(`Reconnecting... Attempt ${reconnectAttempts}`);
        setTimeout(initWebSocket, 3000 * reconnectAttempts);
      }
    };
    
    socket.onerror = (error) => {
      console.error('WebSocket error:', error);
    };
    
  } catch (error) {
    console.error('Failed to create WebSocket:', error);
  }
}

// Test the WebSocket connection
window.addEventListener('load', () => {
  initWebSocket();
  
  // Test function - you can call this from browser console
  window.testWebSocket = () => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      console.log('WebSocket is connected');
    } else {
      console.log('WebSocket is not connected');
    }
  };
});

// Add horizontal scroll with mouse wheel for totals section
document.addEventListener('DOMContentLoaded', function() {
  const totalsSection = document.querySelector('.totals-section');
  
  if (totalsSection) {
    totalsSection.addEventListener('wheel', function(e) {
      // Prevent default vertical scroll
      e.preventDefault();
      
      // Scroll horizontally instead
      this.scrollLeft += e.deltaY * 3;
    }, { passive: false });
  }
});

document.getElementById('kept').onclick = () => {
  const keptDialiogCont = document.createElement('div');
  keptDialiogCont.className = 'kept-cont';
  keptDialiogCont.innerHTML = `
    <div class="content-cont">
      <div class="save-btn-cont">
        <input type="number" placeholder="Kept money">
        <button class="save-btn">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(keptDialiogCont);
  const drwInp = keptDialiogCont.querySelector('input');
  drwInp.focus();
  keptDialiogCont.onclick = (e) => {
    if (e.target === keptDialiogCont) keptDialiogCont.remove();
  }

  keptDialiogCont.querySelector('.save-btn').onclick = async () => {
    const res = fetch(`${serverIP}/update-kept-money?drw=${drwInp.value}`, { method: 'PUT' });
    if (!(await res).json()) return alert('Not Successful');
    keptDialiogCont.remove();
    displayReports();
  }

  drwInp.onkeydown = (e) => {
    if (e.key === 'Enter') keptDialiogCont.querySelector('.save-btn').click();
  }
}

document.getElementById('xer').onclick = () => {
  needProf = true;
  displayReports();
}