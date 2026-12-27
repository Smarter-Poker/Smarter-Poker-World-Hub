/** Is `second` the fresh try of the code download `first`? It asks for the same code and may not ignore a failure. */
export function isSecondTryOf(first, second) {
    return Boolean(
        first?.uses?.startsWith('actions/checkout@') &&
            first.id &&
            first['continue-on-error'] === true &&
            second?.uses === first.uses &&
            JSON.stringify(second.with ?? null) === JSON.stringify(first.with ?? null) &&
            second['continue-on-error'] === undefined &&
            String(second.if ?? '').endsWith(`steps.${first.id}.outcome != 'success'`)
    );
}
