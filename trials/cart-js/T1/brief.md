# T1: Fix the empty cart

A small online shop shows **NaN DT** on its cart page when the cart is empty. It should show 0.

The bug is in the `total` function of `cart.js`.

## Your job

- `total(cart)` must return `0` when the cart is empty.
- Carts with products in them must keep the same total as before.
- Keep the four function names. The tests call them.

## The functions

- `createCart()` returns a new, empty cart.
- `addItem(cart, product, quantity)` adds a product. A product looks like `{ id: 'mug', name: 'Mug', price: 12.5 }`. Prices are in dinars.
- `removeItem(cart, productId)` removes that product completely, whatever its quantity.
- `total(cart)` returns the amount to pay in dinars, as a number.

## How it is tested

Totals may differ from the expected value by less than half a millime (0.0005 DT), so tiny decimal errors don't matter here. Quantities are always whole numbers of 1 or more.

## Run the sample tests

You need Node.js. Put `cart.js` and `sample-tests.js` in the same folder, open a terminal there and run:

```
node sample-tests.js
```

The hidden tests check more cases than the sample tests.
