from app.documents import _amount_in_words


def test_russian_amount_words_handle_thousands_and_ruble_forms():
    assert _amount_in_words(0) == "ноль рублей 00 копеек"
    assert _amount_in_words(21) == "двадцать один рубль 00 копеек"
    assert _amount_in_words(1001) == "одна тысяча один рубль 00 копеек"
    assert _amount_in_words(1234) == "одна тысяча двести тридцать четыре рубля 00 копеек"
    assert _amount_in_words(12025) == "двенадцать тысяч двадцать пять рублей 00 копеек"
