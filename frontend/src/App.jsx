import { useEffect, useMemo, useState } from 'react'

const API = import.meta.env.VITE_API_URL || '/api'

async function request(path, options = {}) {
  const token = localStorage.getItem('delivery-token')
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = data.detail
    const message = typeof detail === 'string'
      ? detail
      : detail?.message || (Array.isArray(detail)
        ? detail.map((issue) => `${issue.loc?.at(-1) || 'Field'}: ${issue.msg}`).join('. ')
        : null)
    throw new Error(message || 'Something went wrong. Please try again.')
  }
  return data
}

function App() {
  const [restaurantId, setRestaurantId] = useState('')
  const [restaurant, setRestaurant] = useState(null)
  const [menu, setMenu] = useState([])
  const [cart, setCart] = useState({})
  const [orders, setOrders] = useState([])
  const [address, setAddress] = useState('')
  const [account, setAccount] = useState(null)
  const [myRestaurants, setMyRestaurants] = useState([])
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState('login')
  const [authError, setAuthError] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [activeView, setActiveView] = useState('discover')
  const [menuDraft, setMenuDraft] = useState({ item_name: '', description: '', price: '' })

  const cartItems = useMemo(() => menu.filter((item) => cart[item.id]), [menu, cart])
  const total = cartItems.reduce((sum, item) => sum + Number(item.price) * cart[item.id], 0)
  const cartCount = Object.values(cart).reduce((sum, qty) => sum + qty, 0)

  useEffect(() => {
    const saved = localStorage.getItem('delivery-account')
    if (!saved) return
    const user = JSON.parse(saved)
    setAccount(user)
    setMyRestaurants(JSON.parse(localStorage.getItem(`delivery-restaurants:${user.email}`) || '[]'))
  }, [])

  async function loadRestaurant(event) {
    event?.preventDefault()
    if (!restaurantId) return
    setLoading(true)
    setError('')
    setNotice('')
    try {
      const [place, items] = await Promise.all([
        request(`/restaurant/${restaurantId}`),
        request(`/menus/restaurants/${restaurantId}/menus`),
      ])
      setRestaurant(place)
      setMenu(items)
      setCart({})
      setActiveView('discover')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function viewPublicMenu(restaurantEntry) {
    setRestaurantId(String(restaurantEntry.id))
    setLoading(true)
    setError('')
    try {
      const [place, items] = await Promise.all([
        request(`/restaurant/${restaurantEntry.id}`),
        request(`/menus/restaurants/${restaurantEntry.id}/menus`),
      ])
      setRestaurant(place)
      setMenu(items)
      setCart({})
      setActiveView('discover')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function loadOrders() {
    if (!localStorage.getItem('delivery-token')) {
      setAuthMode('login')
      setAuthOpen(true)
      return
    }
    setError('')
    setLoading(true)
    try {
      setOrders(await request('/order/all'))
      setActiveView('orders')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function submitAuth(event) {
    event.preventDefault()
    setAuthError('')
    setError('')
    setLoading(true)
    const values = Object.fromEntries(new FormData(event.currentTarget).entries())
    const path = authMode === 'login' ? '/auth/login' : '/auth/signup'
    try {
      const result = await request(path, { method: 'POST', body: JSON.stringify(values) })
      if (authMode === 'signup') {
        setAuthMessage('Account created. Sign in to continue.')
        setAuthMode('login')
        setLoading(false)
        return
      }
      localStorage.setItem('delivery-token', result.access_token)
      const user = { email: values.email.toLowerCase() }
      localStorage.setItem('delivery-account', JSON.stringify(user))
      setAccount(user)
      setMyRestaurants(JSON.parse(localStorage.getItem(`delivery-restaurants:${user.email}`) || '[]'))
      setAuthOpen(false)
    } catch (err) {
      setAuthError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function createRestaurant(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setLoading(true)
    const values = Object.fromEntries(new FormData(event.currentTarget).entries())
    try {
      const created = await request('/restaurant/', { method: 'POST', body: JSON.stringify(values) })
      const next = [...myRestaurants, { ...created, menu: [] }]
      setMyRestaurants(next)
      localStorage.setItem(`delivery-restaurants:${account.email}`, JSON.stringify(next))
      setNotice(`${created.name} created. Add your first menu item below.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function refreshOwnerMenu(restaurantEntry) {
    try {
      const items = await request(`/menus/restaurants/${restaurantEntry.id}/menus`)
      const next = myRestaurants.map((entry) => entry.id === restaurantEntry.id ? { ...entry, menu: items } : entry)
      setMyRestaurants(next)
      localStorage.setItem(`delivery-restaurants:${account.email}`, JSON.stringify(next))
    } catch (err) {
      setError(err.message)
    }
  }

  async function addMenuItem(event, restaurantEntry) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await request('/menus/', {
        method: 'POST',
        body: JSON.stringify({
          restaurant_id: restaurantEntry.id,
          ...menuDraft,
          price: Number(menuDraft.price),
        }),
      })
      setMenuDraft({ item_name: '', description: '', price: '' })
      await refreshOwnerMenu(restaurantEntry)
      setNotice('Menu item added.')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function deleteMenuItem(restaurantEntry, item) {
    setError('')
    try {
      await request(`/menus/${item.id}`, { method: 'DELETE' })
      await refreshOwnerMenu(restaurantEntry)
      setNotice(`${item.item_name} removed from the menu.`)
    } catch (err) {
      setError(err.message)
    }
  }

  async function toggleMenuAvailability(restaurantEntry, item) {
    const status = item.status === 'AVAILABLE' ? 'UNAVAILABLE' : 'AVAILABLE'
    setError('')
    try {
      await request(`/menus/${item.id}/status?status=${status}`, { method: 'PATCH' })
      await refreshOwnerMenu(restaurantEntry)
    } catch (err) {
      setError(err.message)
    }
  }

  function openRestaurantManager() {
    setActiveView('manage')
    setError('')
    if (!localStorage.getItem('delivery-token')) {
      setAuthMode('login')
          setAuthError('')
          setAuthMessage('')
      setAuthOpen(true)
    } else if (account) {
      setMyRestaurants(JSON.parse(localStorage.getItem(`delivery-restaurants:${account.email}`) || '[]'))
    }
  }

  async function placeOrder() {
    if (!localStorage.getItem('delivery-token')) {
      setAuthMode('login')
      setAuthOpen(true)
      return
    }
    if (!address.trim()) {
      setError('Add a delivery address to continue.')
      return
    }
    if (!cartItems.length) return
    setLoading(true)
    setError('')
    try {
      const created = await request('/order', {
        method: 'POST',
        body: JSON.stringify({
          menu_item_id: cartItems[0].id,
          quantity: cart[cartItems[0].id],
          delivery_address: address,
        }),
      })
      setNotice(`Order #${created.id} placed successfully.`)
      setCart({})
      setOrders((current) => [created, ...current])
      setActiveView('orders')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  function signOut() {
    localStorage.removeItem('delivery-token')
    localStorage.removeItem('delivery-account')
    setAccount(null)
    setMyRestaurants([])
    setOrders([])
    setActiveView('discover')
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home" onClick={() => setActiveView('discover')} aria-label="Parcel home">
          <span className="brand-mark">p.</span><span>parcel<span className="brand-period">.</span></span>
        </a>
        <nav className="nav-links" aria-label="Main navigation">
          <button className={activeView === 'discover' ? 'nav-link active' : 'nav-link'} onClick={() => setActiveView('discover')}>Discover</button>
          <button className={activeView === 'orders' ? 'nav-link active' : 'nav-link'} onClick={loadOrders}>Your orders</button>
          <button className={activeView === 'manage' ? 'nav-link active' : 'nav-link'} onClick={openRestaurantManager}><span className="nav-long">For restaurants</span><span className="nav-short">Owners</span></button>
        </nav>
        <div className="nav-actions">
          {account
            ? <button className="account-chip" onClick={signOut}><span className="avatar">{account.email?.[0]?.toUpperCase() || 'A'}</span><span className="account-label">{account.email}</span><span className="signout-label">Sign out</span></button>
            : <button className="sign-in" onClick={() => { setAuthMode('login'); setAuthError(''); setAuthMessage(''); setAuthOpen(true) }}>Sign in</button>}
          <button className="cart-button" onClick={() => document.querySelector('#menu')?.scrollIntoView({ behavior: 'smooth' })}><span>Basket</span><span className="cart-count">{cartCount}</span></button>
        </div>
      </header>

      <main id="home">
        {activeView === 'discover' && <>
          <section className="hero">
            <div className="hero-copy">
              <div className="eyebrow"><span className="eyebrow-line" /> GOOD FOOD, ON ITS WAY</div>
              <h1>Make room<br />for <em>something</em><br />good.</h1>
              <p className="hero-description">Your neighbourhood favourites, made easy. Find a restaurant and order in a few simple steps.</p>
              <form className="search-form" onSubmit={loadRestaurant}>
                <div className="search-field"><span className="pin-icon">+</span><input aria-label="Restaurant ID" inputMode="numeric" type="number" min="1" placeholder="Enter a restaurant ID" value={restaurantId} onChange={(event) => setRestaurantId(event.target.value)} required /><button aria-label="Load restaurant" type="submit" disabled={loading}>{loading ? 'Loading...' : 'Find restaurant'}<span aria-hidden="true">-&gt;</span></button></div>
              </form>
              <div className="hero-footnote"><span className="status-dot" />{restaurant ? `${restaurant.name} | ${restaurant.address}` : 'Browse a menu using its restaurant ID'}</div>
            </div>
            <div className="hero-visual" aria-label="Freshly prepared meal served on a table" role="img">
              <div className="hero-photo" />
              <div className="visual-caption"><span className="caption-line" /><span>MADE FRESH, DELIVERED WITH CARE</span><span className="caption-index">01 / 03</span></div>
              <div className="floating-note"><span className="note-number">01</span><span>Good things<br />are close by.</span></div>
            </div>
          </section>

          <section className="benefits" aria-label="Service highlights">
            <div className="benefit"><span className="benefit-number">01</span><div><h3>Local, by nature</h3><p>Independent spots and neighbourhood favourites.</p></div></div>
            <div className="benefit"><span className="benefit-number">02</span><div><h3>Made to order</h3><p>Freshly prepared and ready when you are.</p></div></div>
            <div className="benefit"><span className="benefit-number">03</span><div><h3>At your door</h3><p>From the kitchen to your place, with care.</p></div></div>
          </section>

          <section className="menu-section" id="menu">
            <div className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> THE MENU</div><h2>{restaurant ? `From ${restaurant.name}` : 'A good meal starts here'}</h2></div>{restaurant && <span className="restaurant-status"><span className="status-dot" />{restaurant.status}</span>}</div>
            {menu.length
              ? <div className="menu-grid">{menu.filter((item) => item.status === 'AVAILABLE').map((item, index) => <article className="menu-card" key={item.id}><div className={`dish-image dish-${index % 4}`}><span className="dish-index">0{index + 1}</span><span className="dish-shape" /></div><div className="dish-details"><div><h3>{item.item_name}</h3><p>{item.description || 'Prepared fresh by the kitchen.'}</p></div><span className="price">INR {Number(item.price).toFixed(0)}</span></div><button className="add-button" disabled={cartItems.length > 0 && !cart[item.id]} onClick={() => setCart((current) => ({ ...current, [item.id]: (current[item.id] || 0) + 1 }))}>{cart[item.id] ? `Added x ${cart[item.id]}` : 'Add to basket'}<span>+</span></button></article>)}</div>
              : <div className="empty-menu"><span className="empty-mark">P.</span><h3>{restaurant ? 'The menu is being updated' : 'Made for what you are craving'}</h3><p>{restaurant ? 'There are no available items at this restaurant right now.' : 'Enter a restaurant ID above to explore its menu and place an order.'}</p></div>}
          </section>
          {cartItems.length > 0 && <section className="checkout-section"><div className="checkout-copy"><div className="eyebrow"><span className="eyebrow-line" /> YOUR BASKET - {cartCount} {cartCount === 1 ? 'ITEM' : 'ITEMS'}</div><h2>Ready when you are.</h2><div className="checkout-items">{cartItems.map((item) => <div className="checkout-row" key={item.id}><span>{item.item_name} <span className="muted">x {cart[item.id]}</span></span><strong>INR {(Number(item.price) * cart[item.id]).toFixed(0)}</strong></div>)}</div><label className="address-label" htmlFor="address">DELIVERY ADDRESS</label><input className="address-input" id="address" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Street, area, city" /><button className="place-order" onClick={placeOrder} disabled={loading}>Place order <span>INR {total.toFixed(0)}</span></button></div><div className="checkout-aside"><span className="aside-index">01 - READY TO GO</span><p>Good food has a way of bringing a day together.</p><span className="aside-rule" /></div></section>}
        </>}

        {activeView === 'orders' && <section className="orders-section"><div className="eyebrow"><span className="eyebrow-line" /> YOUR ACCOUNT</div><div className="section-heading"><h2>Your orders</h2><button className="text-button" onClick={() => setActiveView('discover')}>Back to discovery <span>-&gt;</span></button></div>{orders.length ? <div className="orders-list">{orders.map((order) => <article className="order-card" key={order.id}><div><span className="order-number">ORDER #{String(order.id).padStart(4, '0')}</span><h3>{new Date(order.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</h3><p>{order.order_items?.length || 1} items | {order.delivery_address}</p></div><div className="order-total"><span className="order-status">{order.status.replaceAll('_', ' ')}</span><strong>INR {Number(order.total_price).toFixed(0)}</strong></div></article>)}</div> : <div className="empty-menu"><span className="empty-mark">P.</span><h3>No orders just yet</h3><p>Your next good meal is a few steps away.</p><button className="text-button" onClick={() => setActiveView('discover')}>Explore restaurants <span>-&gt;</span></button></div>}</section>}

        {activeView === 'manage' && <section className="manage-section"><div className="eyebrow"><span className="eyebrow-line" /> RESTAURANT MANAGEMENT</div><div className="section-heading"><div><h2>Your restaurant</h2><p className="manager-intro">Create a restaurant, then build its menu from here.</p></div></div>
          {!myRestaurants.length && <form className="restaurant-create-form" onSubmit={createRestaurant}><h3>Set up your restaurant</h3><label>RESTAURANT NAME<input name="name" minLength="2" maxLength="100" required /></label><label>PHONE<input name="phone" type="tel" minLength="7" required /></label><label>ADDRESS<input name="address" maxLength="255" required /></label><button className="place-order" disabled={loading}>{loading ? 'Saving...' : 'Create restaurant'}<span>-&gt;</span></button><p className="manager-hint">This also upgrades your account to a restaurant owner in the backend.</p></form>}
          {myRestaurants.map((entry) => <article className="owner-restaurant" key={entry.id}><div className="owner-restaurant-heading"><div><span className="order-number">RESTAURANT #{entry.id}</span><h3>{entry.name}</h3><p>{entry.address}</p></div><button className="text-button" type="button" disabled={loading} onClick={() => viewPublicMenu(entry)}>View public menu -&gt;</button></div><div className="owner-menu"><h4>Menu items</h4>{entry.menu?.length ? entry.menu.map((item) => <div className="owner-menu-row" key={item.id}><div><strong>{item.item_name}</strong><span>{item.description || 'No description'} | INR {Number(item.price).toFixed(2)}</span></div><div className="owner-menu-actions"><span className="order-status">{item.status}</span><button type="button" onClick={() => toggleMenuAvailability(entry, item)}>{item.status === 'AVAILABLE' ? 'Mark unavailable' : 'Make available'}</button><button type="button" onClick={() => deleteMenuItem(entry, item)}>Remove</button></div></div>) : <p className="manager-hint">No items yet. Add the first one below.</p>}<form className="menu-create-form" onSubmit={(event) => addMenuItem(event, entry)}><h4>Add a menu item</h4><label>ITEM NAME<input value={menuDraft.item_name} onChange={(event) => setMenuDraft({ ...menuDraft, item_name: event.target.value })} minLength="1" maxLength="255" required /></label><label>DESCRIPTION<input value={menuDraft.description} onChange={(event) => setMenuDraft({ ...menuDraft, description: event.target.value })} maxLength="255" /></label><label>PRICE (INR)<input value={menuDraft.price} onChange={(event) => setMenuDraft({ ...menuDraft, price: event.target.value })} type="number" min="0.01" step="0.01" required /></label><button className="place-order" disabled={loading}>{loading ? 'Saving...' : 'Add to menu'}<span>+</span></button></form></div></article>)}
          {myRestaurants.length > 0 && <form className="restaurant-create-form additional-restaurant" onSubmit={createRestaurant}><h3>Add another restaurant</h3><label>RESTAURANT NAME<input name="name" minLength="2" maxLength="100" required /></label><label>PHONE<input name="phone" type="tel" minLength="7" required /></label><label>ADDRESS<input name="address" maxLength="255" required /></label><button className="place-order" disabled={loading}>Create restaurant<span>-&gt;</span></button></form>}
          {!myRestaurants.length && <div className="owner-empty-note"><p>Already have a restaurant? Sign in on the same browser where you created it to restore its shortcut, or load its menu by restaurant ID from Discover.</p></div>}
        </section>}
      </main>

      <footer className="footer"><a className="brand footer-brand" href="#home"><span className="brand-mark">p.</span><span>parcel<span className="brand-period">.</span></span></a><span>GOOD FOOD. GOOD COMPANY.</span><span>© 2025 PARCEL</span></footer>
      {(notice || error) && <div className={error ? 'toast error-toast' : 'toast'} role="status"><span>{error || notice}</span><button onClick={() => { setError(''); setNotice('') }} aria-label="Dismiss">x</button></div>}
      {authOpen && <div className="modal-backdrop" onClick={() => setAuthOpen(false)}><section className="auth-modal" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={() => setAuthOpen(false)} aria-label="Close">x</button><div className="eyebrow"><span className="eyebrow-line" /> {authMode === 'login' ? 'WELCOME BACK' : 'JOIN PARCEL'}</div><h2>{authMode === 'login' ? 'Good to see you.' : 'Make yourself at home.'}</h2><p className="auth-intro">{authMode === 'login' ? 'Sign in to pick up where you left off.' : 'Create an account to get started.'}</p><form className="auth-form" onSubmit={submitAuth}>{authMode === 'signup' && <><label>YOUR NAME<input name="name" autoComplete="name" minLength="2" maxLength="100" required /></label><label>USERNAME<input name="username" autoComplete="username" minLength="2" maxLength="100" required /></label><label>PHONE<input name="phone" autoComplete="tel" type="tel" minLength="7" maxLength="100" required /></label></>}<label>EMAIL ADDRESS<input name="email" type="email" autoComplete="email" maxLength="100" required /></label><label>PASSWORD<input name="password" type="password" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} minLength="8" maxLength="100" required /></label>{authMessage && <p className="form-success" role="status">{authMessage}</p>}{authError && <p className="form-error" role="alert">{authError}</p>}<button className="place-order" disabled={loading}>{loading ? 'Please wait...' : authMode === 'login' ? 'Sign in' : 'Create account'}<span>-&gt;</span></button></form><p className="auth-switch">{authMode === 'login' ? 'New to Parcel?' : 'Already have an account?'} <button onClick={() => { setAuthMode(authMode === 'login' ? 'signup' : 'login'); setAuthError(''); setAuthMessage('') }}>{authMode === 'login' ? 'Create an account' : 'Sign in'}</button></p>{authMode === 'signup' && <p className="manager-hint">Restaurant owners create an account first, then use For restaurants to set up a restaurant and menu.</p>}</section></div>}
    </div>
  )
}

export default App
