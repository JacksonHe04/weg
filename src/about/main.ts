import './guide'

const id = new URLSearchParams(location.search).get('moment')
if (id && /^[a-z0-9-]{1,64}$/.test(id)) {
  for (const anchor of document.querySelectorAll<HTMLAnchorElement>('[data-return]')) {
    anchor.href = '/?moment=' + id
  }
}
