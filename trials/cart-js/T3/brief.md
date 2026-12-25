# T3: Design the new discounts

The shop wants new discount rules, and it is opening to wholesalers whose carts hold thousands of products. The starter file has no discounts at all. Design them yourself, then explain **three decisions** you made.

## The rules

They apply in this order:

1. **Buy 2, get 1 free**, per product. For every 3 units of the same product, the customer pays for 2. So 7 units cost the price of 5. Three *different* products don't trigger it.
2. **10% off** if the amount after rule 1 is **more than** 100 DT. Exactly 100 DT gets no discount.
3. **One discount code** per cart, applied to what is left:
   - `WELCOME5` takes 5 DT off. The total never goes below 0.
   - `STUDENT15` takes 15% off.

Codes can't stack. Once a cart has a code, every other code is refused and the first one stays.

## Money

- Prices are in dinars with up to 3 decimals: `37.42` means 37 dinars and 420 millimes.
- After each percentage discount (rules 2 and 3), round the amount to the nearest millime. Exactly half a millime rounds **up**.
- `total(cart)` returns dinars as a number, such as `90.001`. **The tests compare it exactly, to the millime.**

## Speed

A wholesaler's cart can hold **20,000 different products**. Adding, removing and calling `total` must all stay fast. The page shows the total again and again while the customer shops.

## The functions

- `createCart()` returns a new, empty cart.
- `addItem(cart, product, quantity)` adds units. Adding the same product again increases its quantity. A product looks like `{ id: 'mug', name: 'Mug', price: 12.5 }`.
- `removeItem(cart, productId)` removes that product completely, whatever its quantity. Nothing happens if it isn't in the cart.
- `applyCode(cart, code)` returns `true` if the code is accepted, even if the cart is still empty. It returns `false` if the code is unknown or the cart already has one.
- `total(cart)` returns the amount to pay. Calling it never changes the cart. An empty cart costs 0.

Every rule depends on what is in the cart *now*, not on what was in it before. Quantities are always whole numbers of 1 or more.

## Run the sample tests

```
node sample-tests.js
```

The hidden tests check the rules, the edge cases, random carts and the speed.
