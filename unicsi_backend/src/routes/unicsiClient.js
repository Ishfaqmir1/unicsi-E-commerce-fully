class UnicsiClient {
  constructor(apiKey, apiSecret) {
    this.apiKey = apiKey;
    this.apiSecret = apiSecret;
    this.baseURL = process.env.UNICSI_API_URL;
  }
  
  async getProducts(filters = {}) {
    return this.request('GET', '/products', { params: filters });
  }
  
  async getProduct(productId) {
    return this.request('GET', `/products/${productId}`);
  }
  
  async createOrder(orderData) {
    return this.request('POST', '/orders', { data: orderData });
  }
  
  async getStockLevels(productIds) {
    return this.request('POST', '/inventory/check', {
      data: { productIds }
    });
  }
  
  async request(method, path, options = {}) {
    const response = await axios({
      method,
      url: `${this.baseURL}${path}`,
      headers: {
        'X-API-Key': this.apiKey,
        'X-API-Secret': this.apiSecret,
        'Content-Type': 'application/json'
      },
      ...options
    });
    
    return response.data;
  }
}