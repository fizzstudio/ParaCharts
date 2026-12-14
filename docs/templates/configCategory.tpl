# {{title}} Configuration

[{{backLabel}}]({{backLink}})

{{description}}

Settings marked with † are advanced. Under each setting's path is the CSS custom property that sets it ([Styling with CSS]({{cssLink}})).

| Setting Path | Description | Default | Type |
|---|---|---|---|
{{#settings}}
| `{{path}}`{{#cssProperty}}<br>`{{cssProperty}}`{{/cssProperty}} | {{description}} | `{{defaultValue}}` | {{validValues}} |
{{/settings}}

{{#hasTypeDefinitions}}
## Type Definitions

{{#typeDefinitions}}
- <span id="{{id}}"></span>**{{name}}**: {{definition}}
{{/typeDefinitions}}
{{/hasTypeDefinitions}}
