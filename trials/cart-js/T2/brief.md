# Find the wrong total

The shop added discount codes. Since then, customers write: **"My total is sometimes wrong."** Some of them pay less than they should. Nobody at the shop can say when it happens.

This time, nobody tells you where the bug is. Reproduce it first, then fix the cause.

## The rules

- `WELCOME10` takes 10% off the whole cart. `STUDENT20` takes 20% off.
- A cart accepts one code. It covers everything in the cart, including products added after the code.
- A customer without a code always pays the normal price.

## Your job

- `total(cart)` must always follow the rules above.
- Keep the five function names. The tests call them.
- On this site, also write **one or two sentences explaining the cause** of the bug: what happens in the code, and when.

## The functions

- `createCart()`, `addItem(cart, product, quantity)`, `removeItem(cart, productId)` and `total(cart)` work as in level 1.
- `applyCode(cart, code)` returns `true` if the code is accepted. It returns `false` if the code is unknown or the cart already has one.

## How it is tested

The tests replay what real customers do: they create carts, add products, remove them, change their mind and enter codes. As on a real site, all customers buy from the same product list.

Totals may differ from the expected value by less than half a millime (0.0005 DT). Quantities are always whole numbers of 1 or more.

## Run the sample tests

```
node sample-tests.js
```

Careful: the sample tests already pass. They don't show the bug.
