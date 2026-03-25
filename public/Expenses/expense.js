const dateInp = document.getElementById('dateRange');
const searInp = document.querySelector('.search');

function getQuerVals() {
  return `date=${dateInp.value}&search=${searInp.value.trim()}`;
}

async function fetchExpenses() {
  const res = await fetch(
    `${serverIP}/fetch-expenses?${getQuerVals()}`
  );
  const data = await res.json();
  return data.expenses;
}

const tBody = document.querySelector('table tbody');
async function displayExpense(expenses) {
  if (!expenses) expenses = await fetchExpenses();

  tBody.innerHTML = expenses.map((exp, ind) => {
    const amount = exp.amount;
    const amouCol = amount >= 0 ? '#25d18c' : 'red';
    const row = `
      <tr>
        <td class="ind-td">${exp.worId === 1 ? '' : exp.worName}</td>
        <td
          class="amount-td" onclick="editAmount(this, ${exp.id})"
          title="Double click to edit"
          style="color: ${amouCol + '!important'};"
        >${amount > 0 ? ('+' + amount): amount}</td>
        <td class="note-td"
          onclick="editNote(this, ${exp.id})"
          title="Double click to edit note"
        >${exp.note}</td>
        <td>${exp.time} -- ${exp.dayAgo}</td>
        <td><i class="fa-solid fa-trash" onclick="deleteExp(${exp.id})"></i></td>
      </tr>
    `;
    return row;
  }).join('');

  updateAmounts(expenses);
}

displayExpense();

function updateAmounts(expenses) {
  const losses = expenses.filter(i => i.amount < 0); 
  let lossTot = 0;
  losses.forEach(l => {
    lossTot += l.amount;
  });

  const profits = expenses.filter(i => i.amount >= 0);
  let profTot = 0;
  profits.forEach(p => {
    profTot += p.amount;
  });

  const differences = profTot + lossTot;

  const lossDiv = document.querySelector('.loss');
  lossDiv.innerHTML = `Loss: ${lossTot}`;
  const profDiv = document.querySelector('.profit');
  profDiv.innerHTML = `Profit: +${profTot}`;
  const diffDiv = document.querySelector('.difference');
  diffDiv.innerHTML = `Difference: ${differences > 0 ? ('+' + differences) : differences}`;
}

function editAmount(td, id) {
  if (td.querySelector('input')) return;
  const oldVal = td.innerHTML.trim().replace('+', '').trim();
  td.innerHTML = `
    <input type="number"
    class="amount-inp"
    value="${oldVal}" 
    onblur="saveAmount(this, ${id}, ${oldVal})" 
    onkeydown="if(event.key==='Enter') this.blur()">
  `;
  td.querySelector('input').focus();
  td.querySelector('input').select();
}

async function saveAmount(input, id, oldVal) {
  const newAmount = input.value.trim();
  const td = input.parentElement;

  if (Number(newAmount) === oldVal) return td.textContent = newAmount;

  const res = await fetch(`${serverIP}/update-exp/${id}?${getQuerVals()}&${worQuer()}&oldVal=${oldVal}`, {
    method: 'PUT',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({ updVal: newAmount, updFi: 'amount' })
  });

  const data = await res.json();
  if (data.success) {
    td.textContent = newAmount;
    displayExpense(data.expenses)
  };
  
}

const addExpButt = document.querySelector('.add-exp-butt');
addExpButt.onclick = async () => {
  const res = await fetch(`${serverIP}/add-expense?${getQuerVals()}&${worQuer()}`);
  const data = await res.json();
  displayExpense(data.expenses);
}

async function deleteExp(id) {
  const result = await Swal.fire({
    title: "Are you sure to delete it?",
    text: "You won't be able to undo this action!",
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Yes, delete it!",
    cancelButtonText: "Cancel",
    customClass: { popup: 'custom-popup' },
  });
  if (!result.isConfirmed) return;
  const res = await fetch(`${serverIP}/delete-exp/${id}?${getQuerVals()}&${worQuer()}`, {
    method: 'DELETE'
  });
  const data = await res.json();
  displayExpense(data.expenses);
}

function editNote(td, id) {
  // open a modal popup for editing the note instead of inline textarea
  if (document.querySelector('.note-modal-overlay')) return; // one modal at a time

  const oldVal = td.textContent.trim();

  const modal = document.createElement('div');
  modal.className = 'note-modal-overlay';

  modal.innerHTML = `
    <div class="note-modal" role="dialog" aria-modal="true">
      <div class="note-modal-header">
        <strong>Edit note</strong>
        <button class="note-modal-close" aria-label="Close">&times;</button>
      </div>
      <div class="note-modal-body">
        <textarea class="note-modal-textarea" spellcheck="false"></textarea>ccccccc
        <div class="note-modal-actions">
          <button class="note-modal-cancel">Cancel</button>
          <button class="note-modal-save">Save</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  // prevent background scroll while modal open
  document.body.classList.add('modal-open');

  const ta = modal.querySelector('.note-modal-textarea');
  const btnSave = modal.querySelector('.note-modal-save');
  const btnCancel = modal.querySelector('.note-modal-cancel');
  const btnClose = modal.querySelector('.note-modal-close');

  ta.value = oldVal;
  ta.focus();
  ta.select();

  // keyboard shortcuts: Esc to cancel, Ctrl/Cmd+Enter to save
  const onKey = async (e) => {
    if (e.key === 'Escape') {
      closeModal();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      await saveAndClose();
    }
  };
  ta.addEventListener('keydown', onKey);

  // close when clicking overlay (outside modal)
  const onOverlayClick = (e) => {
    if (e.target === modal) closeModal();
  };
  modal.addEventListener('click', onOverlayClick);

  btnClose.addEventListener('click', closeModal);
  btnCancel.addEventListener('click', closeModal);

  btnSave.addEventListener('click', saveAndClose);

  async function saveAndClose() {
    const newNote = ta.value;
    // optimistic UI: set cell immediately
    td.textContent = newNote;
    try {
      const res = await fetch(`${serverIP}/update-exp/${id}?${worQuer()}&oldVal=${oldVal}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ updVal: newNote, updFi: 'note' })
      });
      const data = await res.json();
      if (!data.success) {
        console.warn('Note update returned success=false', data);
      }
    } catch (err) {
      console.error('Failed to save note', err);
    }
    closeModal();
  }

  function closeModal() {
    ta.removeEventListener('keydown', onKey);
    modal.removeEventListener('click', onOverlayClick);
    modal.remove();
    document.body.classList.remove('modal-open');
  }
}

flatpickr("#dateRange", {
  mode: "range",
  dateFormat: "Y-m-d"
});

let isTwiceDateClicked = 0;
dateInp.onchange = () => {
  isTwiceDateClicked++;
  if (isTwiceDateClicked === 2) displayExpense();
}

dateInp.onclick = () => {
  isTwiceDateClicked = 0;
}

searInp.oninput = () => {
  displayExpense();
}