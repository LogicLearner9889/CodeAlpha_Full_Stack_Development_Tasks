from django import forms

from .cart import MAX_PER_LINE


class QuantityForm(forms.Form):
    quantity = forms.IntegerField(min_value=1, max_value=MAX_PER_LINE, error_messages={
        "required": "Please enter a quantity.",
        "invalid": "Quantity must be a whole number.",
        "min_value": "Quantity must be at least 1.",
        "max_value": f"Quantity cannot exceed {MAX_PER_LINE}.",
    })


class CheckoutForm(forms.Form):
    full_name = forms.CharField(max_length=120, label="Full name")
    email = forms.EmailField(label="Email")
    address = forms.CharField(widget=forms.Textarea(attrs={"rows": 3}), label="Shipping address", min_length=10,
                              error_messages={"min_length": "Please enter your full address."})

    def clean_full_name(self):
        name = self.cleaned_data["full_name"].strip()
        if len(name) < 2:
            raise forms.ValidationError("Please enter your full name.")
        return name
