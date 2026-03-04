// ============================================
// API Configuration
// ============================================
// Using ExchangeRate API (free tier, no API key needed)
// API Documentation: https://www.exchangerate-api.com/docs
// Alternative APIs:
// - Open Exchange Rates (requires API key): https://openexchangerates.org
// - Fixer.io (requires API key): https://fixer.io
// - CurrencyAPI (free tier): https://currencyapi.com

const API_CONFIG = {
    BASE_URL: 'https://api.exchangerate-api.com/v4/latest',
    // If using an API that requires a key, add it here:
    // API_KEY: 'your_api_key_here',
    TIMEOUT: 10000 // 10 seconds
};

// Cache for exchange rates to reduce API calls
let ratesCache = {
    rates: {},
    lastFetched: null,
    cacheExpiry: 3600000 // 1 hour in milliseconds
};

// Supported currencies
const SUPPORTED_CURRENCIES = ['USD', 'GBP', 'EUR', 'AUD', 'CAD', 'CHF', 'JPY'];

// ============================================
// DOM Elements
// ============================================
// These variables store references to HTML elements for easy access
// This prevents repeated DOM queries and improves performance

// Form and input elements
const form = document.getElementById('converterForm');                    // Main form element
const amountInput = document.getElementById('amount');                    // Input field for currency amount
const fromCurrency = document.getElementById('fromCurrency');             // Dropdown for source currency
const toCurrency = document.getElementById('toCurrency');                 // Dropdown for target currency
const convertBtn = document.getElementById('convertBtn');                 // Button to trigger conversion
const swapBtn = document.getElementById('swapBtn');                       // Button to swap currencies

// Display elements for results and status
const resultDiv = document.getElementById('result');                      // Container for conversion result
const loadingDiv = document.getElementById('loading');                    // Loading indicator container
const errorDiv = document.getElementById('error');                        // Error message container
const errorMessage = document.getElementById('errorMessage');             // Text element for error messages

// Result display elements
const resultAmount = document.getElementById('resultAmount');             // Displays converted amount
const resultCurrency = document.getElementById('resultCurrency');         // Displays result with currency code
const rateFromCurrency = document.getElementById('rateFromCurrency');     // Shows 'from' currency in rate
const rateValue = document.getElementById('rateValue');                   // Shows exchange rate value
const rateToCurrency = document.getElementById('rateToCurrency');         // Shows 'to' currency in rate

// ============================================
// Event Listeners
// ============================================
// These listeners respond to user interactions and trigger appropriate functions

// Form submission - triggers conversion when user clicks Convert button
form.addEventListener('submit', handleConvert);

// Auto-convert on user input - converts in real-time as user types or changes currency
amountInput.addEventListener('input', handleAutoConvert);                // Converts when amount changes
fromCurrency.addEventListener('change', handleAutoConvert);              // Converts when source currency changes
toCurrency.addEventListener('change', handleAutoConvert);                // Converts when target currency changes

// Swap button - exchanges the 'from' and 'to' currencies
swapBtn.addEventListener('click', handleSwap);

// ============================================
// Function: Handle Currency Conversion
// ============================================
async function handleConvert(e) {
    e.preventDefault();
    await performConversion();
}

// ============================================
// Function: Perform Actual Conversion
// ============================================
// Core function that handles the entire conversion process:
// 1. Validates user input
// 2. Fetches live rates from API
// 3. Calculates conversion
// 4. Displays results or error messages
//
async function performConversion() {
    // Step 1: Parse and validate the amount entered by user
    const amount = parseFloat(amountInput.value);
    
    // Check for empty input
    if (!amountInput.value.trim()) {
        showError('Please enter an amount');
        hideResult();
        return;  // Exit early if validation fails
    }

    // Check for non-numeric or negative values
    if (isNaN(amount) || amount < 0) {
        showError('Please enter a valid positive number');
        hideResult();
        return;  // Exit early if validation fails
    }

    // Check for zero amount (no point converting zero)
    if (amount === 0) {
        showError('Amount must be greater than 0');
        hideResult();
        return;  // Exit early if validation fails
    }

    // Step 2: Show loading animation while fetching data
    showLoading();
    hideError();
    hideResult();

    try {
        // Get the selected currencies from dropdowns
        const from = fromCurrency.value;
        const to = toCurrency.value;

        // Validation: Prevent converting the same currency to itself
        if (from === to) {
            showError('Please select different currencies');
            hideLoading();
            return;  // Exit early if validation fails
        }

        // Step 3: Call API function to perform the actual conversion
        // This function fetches live rates and calculates the result
        const result = await convertCurrencyWithAPI(amount, from, to);

        // Step 4: Display the conversion results to the user
        displayResult(
            amount,
            result.convertedAmount,
            result.baseCurrency,
            result.targetCurrency,
            result.exchangeRate
        );

        // Clear error messages and hide loading animation
        hideError();
        hideLoading();

    } catch (error) {
        // If anything goes wrong, catch the error and display it
        console.error('Conversion error:', error);
        showError(error.message || 'An error occurred. Please try again.');
        hideLoading();
    }
}

// ============================================
// Function: Fetch Exchange Rates from API
// ============================================
// Fetches current exchange rates from ExchangeRate API
// Includes smart caching to avoid unnecessary API calls
// Returns an object with exchange rates for the given base currency
//
async function fetchExchangeRates(baseCurrency) {
    try {
        // CACHE CHECK: Before making API call, check if we already have fresh rates
        // This saves time and API calls by reusing data from the last hour
        if (
            ratesCache.rates[baseCurrency] &&                                    // Cache exists for this currency
            ratesCache.lastFetched &&                                             // We know when it was last fetched
            Date.now() - ratesCache.lastFetched < ratesCache.cacheExpiry         // Cache is still valid (< 1 hour old)
        ) {
            console.log(`📦 Using cached rates for ${baseCurrency}`);
            return ratesCache.rates[baseCurrency];  // Return cached rates instead of fetching
        }

        // Cache is expired or doesn't exist, so fetch fresh rates from API
        console.log(`🌐 Fetching live rates for ${baseCurrency}...`);

        // Set up timeout mechanism to prevent hanging requests
        // If API takes longer than 10 seconds, abort the request
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), API_CONFIG.TIMEOUT);

        // Build the complete API URL
        // Example: https://api.exchangerate-api.com/v4/latest/USD
        const url = `${API_CONFIG.BASE_URL}/${baseCurrency}`;

        // FETCH: Send HTTP GET request to the API
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                'Accept': 'application/json'  // Tell API we want JSON format
            },
            signal: controller.signal  // Attach abort controller for timeout
        });

        // Clear the timeout since request completed successfully
        clearTimeout(timeoutId);

        // Check if API returned a successful response (status 200-299)
        if (!response.ok) {
            throw new Error(`API Error: ${response.status} ${response.statusText}`);
        }

        // Parse the response body as JSON
        const data = await response.json();

        // Validate that response has the expected structure
        // API should return an object with a 'rates' property containing currency rates
        if (!data.rates || typeof data.rates !== 'object') {
            throw new Error('Invalid API response structure');
        }

        // CACHE UPDATE: Save the fresh rates for future use
        ratesCache.rates[baseCurrency] = data.rates;     // Store the rates
        ratesCache.lastFetched = Date.now();              // Record the fetch time

        console.log(`✅ Rates fetched successfully for ${baseCurrency}`);
        return data.rates;  // Return the fresh rates

    } catch (error) {
        // ERROR HANDLING: Catch any errors and provide helpful messages
        console.error('❌ Error fetching rates:', error);

        // Check if error was caused by timeout
        if (error.name === 'AbortError') {
            throw new Error('Request timed out. Please try again.');
        }

        // Check if error was caused by network/connectivity issue
        if (error.message.includes('fetch')) {
            throw new Error('Network error. Please check your internet connection.');
        }

        // Any other error
        throw new Error(`Failed to fetch rates: ${error.message}`);
    }
}

// ============================================
// Function: Convert Currency Using API Rates
// ============================================
// Takes an amount and two currencies, then:
// 1. Fetches current exchange rates from API
// 2. Calculates the converted amount
// 3. Returns all result information
//
async function convertCurrencyWithAPI(amount, fromCurrency, toCurrency) {
    try {
        // Step 1: Fetch the exchange rates for the 'from' currency
        // The API returns rates for converting FROM this currency to all others
        const rates = await fetchExchangeRates(fromCurrency);

        // Step 2: Verify that the target currency exists in the rates
        // If not, the API response was incomplete or invalid
        if (!rates[toCurrency]) {
            throw new Error(`Currency ${toCurrency} not found in exchange rates`);
        }

        // Step 3: Get the exchange rate for our target currency
        // This rate tells us how much of the target currency we get per unit of source currency
        const exchangeRate = rates[toCurrency];

        // Step 4: Calculate the converted amount
        // Formula: amount in source currency × exchange rate = amount in target currency
        // Example: 10 USD × 0.79 = 7.90 GBP
        const convertedAmount = amount * exchangeRate;

        // Step 5: Return all the information needed for display
        return {
            convertedAmount: convertedAmount,  // The converted amount (e.g., 7.90)
            exchangeRate: exchangeRate,        // The exchange rate (e.g., 0.79)
            baseCurrency: fromCurrency,        // The source currency (e.g., USD)
            targetCurrency: toCurrency         // The target currency (e.g., GBP)
        };

    } catch (error) {
        // If anything goes wrong, log it and re-throw so caller can handle it
        console.error('Conversion error:', error);
        throw error;
    }
}

// ============================================
// Function: Display Results
// ============================================
// Updates the result display with conversion information
// Formats numbers to 2 decimal places for currency amounts
// Shows the exchange rate to 4 decimal places
//
function displayResult(amount, converted, from, to, rate) {
    // Display the original amount and source currency
    // Example: "10.00 USD =" or "1,234.56 USD =" (with thousand separators)
    resultAmount.textContent = `${formatCurrency(amount)} ${from} =`;
    
    // Display the converted amount and target currency
    // Example: "7,890.50 GBP"
    resultCurrency.textContent = `${formatCurrency(converted)} ${to}`;
    
    // Display the exchange rate information
    // Shows: "1 USD = 0.7900 GBP"
    rateFromCurrency.textContent = from;         // Source currency code
    rateValue.textContent = rate.toFixed(4);     // Rate to 4 decimal places
    rateToCurrency.textContent = to;             // Target currency code

    // Make the result container visible
    showResult();
}

// ============================================
// Function: Handle Auto-Convert
// ============================================
// Converts automatically when user types or changes currency selections
// Only performs conversion if amount is valid (not empty, is a number, > 0)
//
function handleAutoConvert() {
    // Parse the amount entered by user
    const amount = parseFloat(amountInput.value);
    
    // Only proceed if all conditions are met:
    // 1. amountInput.value - Field has some text
    // 2. !isNaN(amount) - Text is a valid number
    // 3. amount > 0 - Number is greater than zero
    if (amountInput.value && !isNaN(amount) && amount > 0) {
        performConversion();  // Trigger the conversion
    }
}

// ============================================
// Function: Handle Currency Swap
// ============================================
// Swaps the 'from' and 'to' currencies
// Then performs auto-conversion with the new currency selection
//
function handleSwap(e) {
    e.preventDefault();  // Prevent default button behavior
    
    // Swap the two currency selections using temporary variable
    // Example: If FROM=USD and TO=GBP, after swap FROM=GBP and TO=USD
    const temp = fromCurrency.value;   // Store current 'from' currency
    fromCurrency.value = toCurrency.value;  // Move 'to' currency to 'from'
    toCurrency.value = temp;           // Move stored 'from' currency to 'to'

    // Re-run conversion with swapped currencies
    handleAutoConvert();
}

// ============================================
// Utility Functions: Show/Hide Elements
// ============================================
// These functions control the visibility of different UI sections
// They work by adding/removing the 'hidden' CSS class
//

// Loading Indicator Functions
function showLoading() {
    // Display the loading spinner and message
    loadingDiv.classList.remove('hidden');
}

function hideLoading() {
    // Hide the loading spinner
    loadingDiv.classList.add('hidden');
}

// Result Display Functions
function showResult() {
    // Display the conversion results
    resultDiv.classList.remove('hidden');
}

function hideResult() {
    // Hide the conversion results
    resultDiv.classList.add('hidden');
}

// Error Message Functions
function showError(message) {
    // Set the error message text and display it
    errorMessage.textContent = message;
    errorDiv.classList.remove('hidden');
}

function hideError() {
    // Hide the error message
    errorDiv.classList.add('hidden');
}

// ============================================
// Helper Function: Format Currency Numbers
// ============================================
// Formats numbers with thousand separators (commas) and 2 decimal places
// Example: 1000.5 becomes "1,000.50"
// Example: 1234567.8 becomes "1,234,567.80"
//
function formatCurrency(number) {
    return number.toLocaleString('en-US', {
        minimumFractionDigits: 2,  // Always show 2 decimal places
        maximumFractionDigits: 2   // Never show more than 2 decimal places
    });
}

// ============================================
// Initialize App - Runs when Page Loads
// ============================================
// Setup initial state and prepare the application
//
window.addEventListener('load', () => {
    // Set focus to amount input so user can start typing immediately
    amountInput.focus();
    
    // Set a default amount for easier testing
    // Default to 1 so user can see rate immediately
    amountInput.value = '1';
    
    // Log startup information to browser console (for debugging)
    console.log('💱 Currency Converter App Loaded');
    console.log('✅ Using Live Exchange Rates from ExchangeRate API');
    console.log('📡 Supported currencies:', SUPPORTED_CURRENCIES);
    console.log('⏱️ Rates will be cached for 1 hour to reduce API calls');
});

