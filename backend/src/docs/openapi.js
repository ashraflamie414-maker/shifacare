// OpenAPI 3.0 description of the API, served at /api/v1/docs (UI) and /api/v1/openapi.json.
const ref = (n) => ({ $ref: `#/components/schemas/${n}` });
const json = (schema) => ({ 'application/json': { schema } });
const body = (schema) => ({ required: true, content: json(schema) });
const ok = (description, schema) => ({ description, ...(schema && { content: json(schema) }) });
const err = (description) => ({ description, content: json(ref('Error')) });
const E = { 400: err('Validation error'), 401: err('Not logged in or token expired'), 403: err('Role not allowed'), 404: err('Not found'), 409: err('Conflict'), 429: err('Rate limit') };
const pick = (...codes) => Object.fromEntries(codes.map((c) => [c, E[c]]));
const auth = [{ bearerAuth: [] }];
const idParam = (name, desc) => ({ name, in: 'path', required: true, schema: { type: 'string' }, description: desc });
const q = (name, schema, description) => ({ name, in: 'query', schema, description });
const paging = [q('page', { type: 'integer', minimum: 1 }), q('limit', { type: 'integer', minimum: 1, maximum: 50 })];
const page = (item) => ({ type: 'object', properties: { items: { type: 'array', items: ref(item) }, total: { type: 'integer' }, page: { type: 'integer' }, pages: { type: 'integer' } } });

const productFilters = [
  q('search', { type: 'string' }, 'Text in name or description'),
  q('audience', { type: 'string', enum: ['adults', 'kids', 'seniors'] }),
  q('need', { type: 'string', enum: ['pain', 'cold-flu', 'vitamins', 'skin', 'digestive', 'first-aid'] }),
  q('availability', { type: 'string', enum: ['in-stock', 'out-of-stock'] }),
  q('minPrice', { type: 'number' }), q('maxPrice', { type: 'number' }),
  q('category', { type: 'string' }), q('sort', { type: 'string', enum: ['newest', 'price-asc', 'price-desc', 'name'] }),
  q('ids', { type: 'string' }, 'Comma separated product ids')
];

module.exports = {
  openapi: '3.0.3',
  info: { title: 'Shifacare API', version: '1.0.0', description: 'Online pharmacy API: catalogue, cart, orders, prescriptions, staff tools. Base path /api/v1. Four separate roles: customer, staff, pharmacist, admin. No token gives 401, a role without the permission gives 403. Admins review prescriptions only with the separate prescriptions:override permission (reason required, audited). Errors are always JSON: { "error": "message" }.' },
  servers: [{ url: '/api/v1' }],
  tags: ['Auth', 'Products', 'Cart', 'Addresses', 'Orders', 'Prescriptions', 'Notifications', 'Staff', 'Admin', 'System'].map((name) => ({ name })),
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Error: { type: 'object', properties: { error: { type: 'string' } } },
      User: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' }, role: { type: 'string', enum: ['customer', 'staff', 'pharmacist', 'admin'] }, permissions: { type: 'array', items: { type: 'string' } }, prescriptionOverride: { type: 'boolean' } } },
      Product: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' }, description: { type: 'string' }, price: { type: 'number' }, image: { type: 'string' }, category: { type: 'string' }, form: { type: 'string' }, needs: { type: 'array', items: { type: 'string' } }, audiences: { type: 'array', items: { type: 'string' } }, requiresPrescription: { type: 'boolean' }, stockQuantity: { type: 'integer' }, available: { type: 'boolean' }, isActive: { type: 'boolean' } } },
      ProductInput: { type: 'object', required: ['name', 'description', 'price', 'category', 'form'], properties: { name: { type: 'string' }, description: { type: 'string' }, price: { type: 'number' }, category: { type: 'string' }, form: { type: 'string' }, image: { type: 'string' }, needs: { type: 'array', items: { type: 'string' } }, audiences: { type: 'array', items: { type: 'string' } }, requiresPrescription: { type: 'boolean' }, stockQuantity: { type: 'integer' }, isActive: { type: 'boolean' } } },
      Cart: { type: 'object', properties: { items: { type: 'array', items: { type: 'object' } }, itemCount: { type: 'integer' }, subtotal: { type: 'number' }, deliveryFee: { type: 'number' }, total: { type: 'number' }, requiresPrescription: { type: 'boolean' } } },
      Address: { type: 'object', properties: { _id: { type: 'string' }, label: { type: 'string' }, street: { type: 'string' }, city: { type: 'string' }, governorate: { type: 'string' }, postalCode: { type: 'string' } } },
      Card: { type: 'object', required: ['number', 'expiry', 'cvv'], properties: { number: { type: 'string', example: '4242 4242 4242 4242' }, expiry: { type: 'string', example: '12/30' }, cvv: { type: 'string', example: '123' } } },
      OrderInput: { type: 'object', required: ['addressId', 'paymentMethod'], properties: { addressId: { type: 'string' }, paymentMethod: { type: 'string', enum: ['cash_on_delivery', 'card'] }, expectedTotal: { type: 'number' }, prescriptionId: { type: 'string' }, card: ref('Card') } },
      Order: { type: 'object', properties: { id: { type: 'string' }, orderNumber: { type: 'string' }, status: { type: 'string', enum: ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled'] }, items: { type: 'array', items: { type: 'object' } }, totalAmount: { type: 'number' }, payment: { type: 'object' }, address: { type: 'object' }, history: { type: 'array', items: { type: 'object' } } } },
      Prescription: { type: 'object', properties: { id: { type: 'string' }, originalName: { type: 'string' }, status: { type: 'string', enum: ['pending', 'approved', 'rejected'] }, uploadedAt: { type: 'string', format: 'date-time' }, reviewNotes: { type: 'string' }, used: { type: 'boolean' } } },
      Stats: { type: 'object', properties: { orders: { type: 'integer' }, sales: { type: 'number' }, average: { type: 'number' }, lowStock: { type: 'integer' }, byStatus: { type: 'array', items: { type: 'object' } }, salesByDay: { type: 'array', items: { type: 'object' } }, topProducts: { type: 'array', items: { type: 'object' } } } },
      ProductPage: page('Product'), OrderPage: page('Order')
    }
  },
  paths: {
    '/auth/register': { post: { tags: ['Auth'], summary: 'Create a customer account', requestBody: body({ type: 'object', required: ['fullName', 'email', 'password'], properties: { fullName: { type: 'string' }, email: { type: 'string' }, password: { type: 'string', minLength: 8 } } }), responses: { 201: ok('Created', { type: 'object', properties: { user: ref('User') } }), ...pick(400, 409, 429) } } },
    '/auth/login': { post: { tags: ['Auth'], summary: 'Log in. Returns a 15 minute access token and sets the HTTP-only refresh cookie', requestBody: body({ type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } }), responses: { 200: ok('Logged in', { type: 'object', properties: { token: { type: 'string' }, user: ref('User') } }), ...pick(400, 401, 429) } } },
    '/auth/refresh': { post: { tags: ['Auth'], summary: 'Rotate the refresh cookie and get a new access token', responses: { 200: ok('New token', { type: 'object', properties: { token: { type: 'string' }, user: ref('User') } }), 401: E[401] } } },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Revoke the refresh token family and clear the cookie', responses: { 200: ok('Logged out') } } },
    '/auth/me': { get: { tags: ['Auth'], summary: 'Current user', security: auth, responses: { 200: ok('User', { type: 'object', properties: { user: ref('User') } }), 401: E[401] } } },
    '/products': {
      get: { tags: ['Products'], summary: 'List products (paginated, multi-filter)', parameters: [...paging, ...productFilters], responses: { 200: ok('Page of products', ref('ProductPage')), 400: E[400] } },
      post: { tags: ['Products'], summary: 'Create a product (staff, admin). Audited', security: auth, requestBody: body(ref('ProductInput')), responses: { 201: ok('Created', ref('Product')), ...pick(400, 401, 403) } }
    },
    '/products/categories': { get: { tags: ['Products'], summary: 'Category names', responses: { 200: ok('Names') } } },
    '/products/{id}': {
      get: { tags: ['Products'], summary: 'One product by numeric id', parameters: [idParam('id', 'Numeric product id')], responses: { 200: ok('Product', ref('Product')), 404: E[404] } },
      put: { tags: ['Products'], summary: 'Update a product (partial) (staff, admin). Audited', security: auth, parameters: [idParam('id')], requestBody: body(ref('ProductInput')), responses: { 200: ok('Updated', ref('Product')), ...pick(400, 401, 403, 404) } },
      delete: { tags: ['Products'], summary: 'Hide a product (soft delete) (staff, admin). Audited', security: auth, parameters: [idParam('id')], responses: { 200: ok('Hidden'), ...pick(401, 403, 404, 409) } }
    },
    '/products/{id}/stock': { patch: { tags: ['Products'], summary: 'Set stock quantity (staff, admin). Audited', security: auth, parameters: [idParam('id')], requestBody: body({ type: 'object', properties: { stockQuantity: { type: 'integer' } } }), responses: { 200: ok('Updated', ref('Product')), ...pick(400, 401, 403, 404) } } },
    '/cart': {
      get: { tags: ['Cart'], summary: 'My cart with live prices and stock (customer only)', security: auth, responses: { 200: ok('Cart', ref('Cart')), 401: E[401] } },
      delete: { tags: ['Cart'], summary: 'Empty the cart', security: auth, responses: { 200: ok('Empty cart', ref('Cart')) } }
    },
    '/cart/items': { post: { tags: ['Cart'], summary: 'Add a product', security: auth, requestBody: body({ type: 'object', required: ['productId'], properties: { productId: { type: 'integer' }, quantity: { type: 'integer' } } }), responses: { 201: ok('Cart', ref('Cart')), ...pick(400, 401, 404, 409) } } },
    '/cart/items/{productId}': {
      put: { tags: ['Cart'], summary: 'Set quantity', security: auth, parameters: [idParam('productId')], requestBody: body({ type: 'object', properties: { quantity: { type: 'integer' } } }), responses: { 200: ok('Cart', ref('Cart')), ...pick(400, 401, 404, 409) } },
      delete: { tags: ['Cart'], summary: 'Remove a product', security: auth, parameters: [idParam('productId')], responses: { 200: ok('Cart', ref('Cart')) } }
    },
    '/addresses': {
      get: { tags: ['Addresses'], summary: 'My addresses', security: auth, responses: { 200: ok('List') } },
      post: { tags: ['Addresses'], summary: 'Add an address', security: auth, requestBody: body(ref('Address')), responses: { 201: ok('Created', ref('Address')), ...pick(400, 401) } }
    },
    '/addresses/{id}': {
      put: { tags: ['Addresses'], summary: 'Update an address', security: auth, parameters: [idParam('id')], requestBody: body(ref('Address')), responses: { 200: ok('Updated', ref('Address')), ...pick(400, 404) } },
      delete: { tags: ['Addresses'], summary: 'Delete an address', security: auth, parameters: [idParam('id')], responses: { 200: ok('Deleted'), 404: E[404] } }
    },
    '/orders': {
      post: { tags: ['Orders'], summary: 'Place an order from the cart. Send an Idempotency-Key header to make retries safe', security: auth, parameters: [{ name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } }], requestBody: body(ref('OrderInput')), responses: { 201: ok('Created: { order, duplicate:false }'), 200: ok('Same key seen before: { order, duplicate:true }'), ...pick(400, 401, 403, 409) } },
      get: { tags: ['Orders'], summary: 'My orders (paginated)', security: auth, parameters: [...paging, q('status', { type: 'string' }), q('from', { type: 'string', format: 'date' }), q('to', { type: 'string', format: 'date' })], responses: { 200: ok('Page', ref('OrderPage')), 401: E[401] } }
    },
    '/orders/{id}': { get: { tags: ['Orders'], summary: 'One order (the customer who owns it, staff or admin)', security: auth, parameters: [idParam('id')], responses: { 200: ok('Order', ref('Order')), ...pick(401, 404) } } },
    '/orders/{id}/pay': { post: { tags: ['Orders'], summary: 'Pay or retry payment, or switch to cash on delivery', security: auth, parameters: [idParam('id')], requestBody: body({ type: 'object', properties: { paymentMethod: { type: 'string' }, card: ref('Card') } }), responses: { 200: ok('Order', ref('Order')), ...pick(400, 401, 404, 409) } } },
    '/orders/{id}/cancel': { post: { tags: ['Orders'], summary: 'Cancel a confirmed order (stock is returned)', security: auth, parameters: [idParam('id')], responses: { 200: ok('Order', ref('Order')), ...pick(401, 404, 409) } } },
    '/prescriptions': { post: { tags: ['Prescriptions'], summary: 'Upload a prescription (JPG, PNG or PDF, up to 4 MB). Stored in Cloudinary when configured', security: auth, requestBody: { required: true, content: { 'multipart/form-data': { schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } } } }, responses: { 201: ok('Uploaded', ref('Prescription')), ...pick(400, 401), 413: err('File too large') } } },
    '/prescriptions/mine': { get: { tags: ['Prescriptions'], summary: 'My prescriptions', security: auth, responses: { 200: ok('List') } } },
    '/prescriptions/pending': { get: { tags: ['Prescriptions'], summary: 'Review queue (pharmacist; admin only with prescriptions:override and an overrideReason query parameter)', parameters: [q('overrideReason', { type: 'string' }, 'Admin override only: why (5+ characters). Recorded in the audit log')], security: auth, responses: { 200: ok('List'), ...pick(401, 403) } } },
    '/prescriptions/{id}/approve': { patch: { tags: ['Prescriptions'], summary: 'Approve (pharmacist, or admin override). Audited', security: auth, parameters: [idParam('id')], responses: { 200: ok('Approved', ref('Prescription')), ...pick(401, 403, 404, 409) } } },
    '/prescriptions/{id}/reject': { patch: { tags: ['Prescriptions'], summary: 'Reject with a reason (pharmacist, or admin override). Audited', security: auth, parameters: [idParam('id')], requestBody: body({ type: 'object', required: ['reason'], properties: { reason: { type: 'string', minLength: 3 } } }), responses: { 200: ok('Rejected', ref('Prescription')), ...pick(400, 401, 403, 404, 409) } } },
    '/prescriptions/{id}/file': { get: { tags: ['Prescriptions'], summary: 'Download the file (owner, pharmacist, or admin override with a reason). Staff are refused. Opening it by a reviewer is audited', security: auth, parameters: [idParam('id')], responses: { 200: ok('File bytes'), ...pick(401, 403, 404) } } },
    '/prescriptions/reviewed': { get: { tags: ['Prescriptions'], summary: 'Review history: who decided, when, and what (pharmacist, or admin override)', security: auth, responses: { 200: ok('List'), ...pick(401, 403) } } },
    '/prescriptions/{id}/context': { get: { tags: ['Prescriptions'], summary: 'The least a reviewer needs: customer name and the prescription items of the linked order or cart', security: auth, parameters: [idParam('id')], responses: { 200: ok('Context'), ...pick(401, 403, 404) } } },
    '/prescriptions/{id}/correct': { post: { tags: ['Prescriptions'], summary: 'Documented correction of a decision, only before the prescription is used for an order. Audited', security: auth, parameters: [idParam('id')], requestBody: body({ type: 'object', required: ['status', 'correctionReason'], properties: { status: { type: 'string', enum: ['approved', 'rejected'] }, correctionReason: { type: 'string', minLength: 10 }, reason: { type: 'string', description: 'Required when status is rejected' } } }), responses: { 200: ok('Corrected', ref('Prescription')), ...pick(400, 401, 403, 404, 409) } } },
    '/notifications': { get: { tags: ['Notifications'], summary: 'My notifications and unread count', security: auth, responses: { 200: ok('{ notifications, unreadCount }') } } },
    '/notifications/read-all': { post: { tags: ['Notifications'], summary: 'Mark all as read', security: auth, responses: { 200: ok('Done') } } },
    '/notifications/{id}/read': { patch: { tags: ['Notifications'], summary: 'Mark one as read', security: auth, parameters: [idParam('id')], responses: { 200: ok('Done'), 404: E[404] } } },
    '/staff/orders': { get: { tags: ['Staff'], summary: 'All orders (paginated, filters) (staff, admin). Staff do not see customer emails', security: auth, parameters: [...paging, q('status', { type: 'string' }), q('paymentStatus', { type: 'string' }), q('paymentMethod', { type: 'string' }), q('search', { type: 'string' }), q('from', { type: 'string' }), q('to', { type: 'string' }), q('minTotal', { type: 'number' }), q('maxTotal', { type: 'number' })], responses: { 200: ok('Page', ref('OrderPage')), ...pick(401, 403) } } },
    '/staff/orders/{id}/status': { patch: { tags: ['Staff'], summary: 'Move an order forward: confirmed, processing, shipped, delivered (or cancelled). Staff, or admin as an intervention (reason required). Audited', security: auth, parameters: [idParam('id')], requestBody: body({ type: 'object', properties: { status: { type: 'string' }, reason: { type: 'string', minLength: 5, description: 'Required for an admin' } } }), responses: { 200: ok('Order', ref('Order')), ...pick(400, 401, 403, 404, 409) } } },
    '/staff/products': { get: { tags: ['Staff'], summary: 'All products including hidden ones (paginated) (staff, admin)', security: auth, parameters: [...paging, ...productFilters, q('active', { type: 'string', enum: ['true', 'false'] })], responses: { 200: ok('Page', ref('ProductPage')), ...pick(401, 403) } } },
    '/staff/stats': { get: { tags: ['Staff'], summary: 'Dashboard numbers computed by the database. Admin: full. Staff: operational numbers only (no sales)', security: auth, parameters: [q('days', { type: 'integer', description: '0 = all time' })], responses: { 200: ok('Stats', ref('Stats')), ...pick(401, 403) } } },
    '/admin/users': { get: { tags: ['Admin'], summary: 'List users (admin)', security: auth, parameters: [...paging, q('role', { type: 'string' }), q('search', { type: 'string' })], responses: { 200: ok('Page'), ...pick(401, 403) } },
      post: { tags: ['Admin'], summary: 'Create a staff or pharmacist account (admin). Audited', security: auth, requestBody: body({ type: 'object', required: ['name', 'email', 'password', 'role'], properties: { name: { type: 'string' }, email: { type: 'string' }, password: { type: 'string', minLength: 8 }, role: { type: 'string', enum: ['staff', 'pharmacist'] }, phone: { type: 'string' } } }), responses: { 201: ok('Created', ref('User')), ...pick(400, 401, 403, 409) } } },
    '/admin/users/{id}': { patch: { tags: ['Admin'], summary: 'Change role, disable or enable an account (admin). Audited. Not for yourself', security: auth, parameters: [idParam('id')], requestBody: body({ type: 'object', properties: { role: { type: 'string', enum: ['customer', 'staff', 'pharmacist', 'admin'] }, isActive: { type: 'boolean' }, reason: { type: 'string', description: 'Required when making someone an admin' } } }), responses: { 200: ok('User'), ...pick(400, 401, 403, 404, 409) } } },
    '/admin/users/{id}/permissions': { put: { tags: ['Admin'], summary: 'Switch the optional prescriptions:override permission on or off for an admin. Reason required, never for yourself. Audited', security: auth, parameters: [idParam('id')], requestBody: body({ type: 'object', required: ['permission', 'enabled', 'reason'], properties: { permission: { type: 'string', enum: ['prescriptions:override'] }, enabled: { type: 'boolean' }, reason: { type: 'string', minLength: 5 } } }), responses: { 200: ok('User'), ...pick(400, 401, 403, 404, 409) } } },
    '/admin/audit': { get: { tags: ['Admin'], summary: 'Audit log, newest first (admin). Read only: nothing can edit or delete it', security: auth, parameters: [...paging, q('action', { type: 'string' }, 'Starts with, e.g. prescription.'), q('actor', { type: 'string' }, 'Email contains'), q('entityType', { type: 'string', enum: ['user', 'product', 'order', 'prescription'] }), q('entityId', { type: 'string' }), q('result', { type: 'string', enum: ['success', 'denied', 'failed'] }), q('from', { type: 'string' }), q('to', { type: 'string' })], responses: { 200: ok('Page'), ...pick(400, 401, 403) } } },
    '/admin/reports': { get: { tags: ['Admin'], summary: 'Daily sales reports made by the background job', security: auth, responses: { 200: ok('List'), ...pick(401, 403) } } },
    '/admin/reports/generate': { post: { tags: ['Admin'], summary: 'Generate a report now', security: auth, requestBody: body({ type: 'object', properties: { date: { type: 'string', format: 'date' } } }), responses: { 201: ok('Report'), ...pick(400, 401, 403) } } },
    '/admin/emails': { get: { tags: ['Admin'], summary: 'Email queue and outcome', security: auth, responses: { 200: ok('List'), ...pick(401, 403) } } },
    '/admin/jobs/email-queue': { post: { tags: ['Admin'], summary: 'Send queued emails now', security: auth, responses: { 200: ok('Result'), ...pick(401, 403) } } },
    '/jobs/daily': { get: { tags: ['System'], summary: 'Daily job (Vercel Cron). Needs Authorization: Bearer CRON_SECRET', responses: { 200: ok('Result'), 401: E[401] } } },
    '/payments/paymob/webhook': { post: { tags: ['System'], summary: 'Paymob transaction callback (HMAC signed)', parameters: [q('hmac', { type: 'string' })], responses: { 200: ok('Received'), 401: E[401] } } }
  }
};
