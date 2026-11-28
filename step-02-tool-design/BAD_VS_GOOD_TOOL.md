# Bad Tool vs. Good Tool Design (Stockroom Notes)

## Bad Tool (`manage_notes`)
- One big tool handling `list`, `get`, `create`, and `delete` via an `action` field.
- Unclear schemas and weak safety signals for the model.

## Good Tools (`list_notes`, `get_note`, `create_note`, `delete_note`)
- Separate, focused tools with clear descriptions and `zod` input validation.
- Clear annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`) and helpful error responses.