const button = document.querySelector('#counter')
let clicks = 0
button.addEventListener('click', () => { clicks += 1; button.textContent = `Clicks: ${clicks}` })
